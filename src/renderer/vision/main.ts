import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import type { Classifications, FaceLandmarkerResult, Matrix } from '@mediapipe/tasks-vision'
import type { VisionConfig } from '@shared/types'

interface VisionApi {
  update: (state: Record<string, unknown>) => void
  ready: () => void
  onForceStart: (callback: () => void) => () => void
  onIdle?: (callback: () => void) => () => void
  onStart?: (callback: () => void) => () => void
  onPhase?: (callback: (phase: string) => void) => () => void
  onConfig?: (callback: (config: VisionConfig) => void) => () => void
}

const vision = (window as unknown as { vision?: VisionApi }).vision
const video = document.getElementById('video') as HTMLVideoElement

const LOCAL_WASM = 'blinkbuddy-model://models/wasm'
const LOCAL_TASK = 'blinkbuddy-model://models/face_landmarker.task'
const START_RETRY_MS = 4000
const MAX_START_RETRIES = 3

const BLINK_ACTIVE_MS = 90
const BLINK_BATTERY_MS = 120
const WORK_FAST_MS = 380
const WORK_BATTERY_MS = 600
const BREAK_INTERVAL_MS = 200
const AWAY_INTERVAL_MS = 650

const YAW_THRESHOLD_DEG = 22
const PITCH_UP_THRESHOLD_DEG = 16
const PITCH_DOWN_THRESHOLD_DEG = 22

const BLINK_CLOSE_SCORE = 0.44
const BLINK_OPEN_SCORE = 0.24
const BLINK_MIN_DURATION_MS = 50
const BLINK_MAX_DURATION_MS = 650

let landmarker: FaceLandmarker | null = null
let phase: 'idle' | 'starting' | 'running' = 'idle'
let detectTimer: number | null = null
let stream: MediaStream | null = null
let retries = 0
let retryTimer: number | null = null
let inFlight = false
let lastVideoTime = -1
let lastDetectTs = 0
let currentAppPhase = 'WORKING'

let config: VisionConfig = {
  batterySave: true,
  blinkReminder: true,
  yawOffset: 0,
  pitchOffset: 0
}

// Temporal smoothing / hysteresis state
let smoothedFacePresent = false
let smoothedLookingAway = false
let missedFrames = 0
let presentFrames = 0
let awayFrames = 0
let atScreenFrames = 0

// Blink tracking state
let eyeClosed = false
let eyeClosedAt = 0
let totalBlinks = 0
let lastBlinkAt: number | null = null
const blinkTimestamps: number[] = []

function report(patch: Record<string, unknown>): void {
  vision?.update(patch)
}

async function ensureLandmarker(): Promise<boolean> {
  if (landmarker) return true
  try {
    const fileset = await FilesetResolver.forVisionTasks(LOCAL_WASM)
    const baseOptions = { modelAssetPath: LOCAL_TASK }
    const sharedOpts = {
      runningMode: 'VIDEO' as const,
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true
    }

    try {
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        ...sharedOpts
      })
      console.log('[vision] MediaPipe FaceLandmarker loaded (GPU delegate)')
    } catch {
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        ...sharedOpts
      })
      console.log('[vision] MediaPipe FaceLandmarker loaded (CPU delegate)')
    }
    return true
  } catch (error) {
    console.error('[vision] MediaPipe initialization failed', error)
    report({
      facePresent: false,
      lookingAway: false,
      error: 'Bundled MediaPipe face model failed to load. Run: npm run fetch:models'
    })
    return false
  }
}

function blendshapeMap(classifications: Classifications | undefined): Map<string, number> {
  const map = new Map<string, number>()
  if (!classifications?.categories) return map
  for (const cat of classifications.categories) {
    map.set(cat.categoryName, cat.score)
  }
  return map
}

function extractPoseDeg(matrix: Matrix | undefined): { yawDeg: number; pitchDeg: number } {
  if (!matrix?.data || matrix.data.length < 16) return { yawDeg: 0, pitchDeg: 0 }
  const m = matrix.data
  // Detect column-major (translation at 12..14) vs row-major (translation at 3,7,11)
  const colTrans = Math.abs(m[12]) + Math.abs(m[13]) + Math.abs(m[14])
  const rowTrans = Math.abs(m[3]) + Math.abs(m[7]) + Math.abs(m[11])
  const colMajor = colTrans >= rowTrans

  // Local +Z axis (nose-outward vector toward camera)
  const fx = colMajor ? m[8] : m[2]
  const fy = colMajor ? m[9] : m[6]
  const fz = Math.max(0.001, Math.abs(colMajor ? m[10] : m[10]))

  const yawDeg = Math.atan2(fx, fz) * (180 / Math.PI)
  const pitchDeg = Math.atan2(fy, fz) * (180 / Math.PI)
  return {
    yawDeg: Math.round(yawDeg * 10) / 10,
    pitchDeg: Math.round(pitchDeg * 10) / 10
  }
}

function evaluateGazeAndPose(result: FaceLandmarkerResult, shapes: Map<string, number>): {
  yawDeg: number
  pitchDeg: number
  gazeAway: boolean
  away: boolean
} {
  const { yawDeg, pitchDeg } = extractPoseDeg(result.facialTransformationMatrixes?.[0])
  const relYaw = yawDeg - config.yawOffset
  const relPitch = pitchDeg - config.pitchOffset

  const poseAway =
    Math.abs(relYaw) > YAW_THRESHOLD_DEG ||
    relPitch > PITCH_UP_THRESHOLD_DEG ||
    relPitch < -PITCH_DOWN_THRESHOLD_DEG

  const lookUp = ((shapes.get('eyeLookUpLeft') ?? 0) + (shapes.get('eyeLookUpRight') ?? 0)) / 2
  const lookDown = ((shapes.get('eyeLookDownLeft') ?? 0) + (shapes.get('eyeLookDownRight') ?? 0)) / 2
  const lookLeft = ((shapes.get('eyeLookOutLeft') ?? 0) + (shapes.get('eyeLookInRight') ?? 0)) / 2
  const lookRight = ((shapes.get('eyeLookInLeft') ?? 0) + (shapes.get('eyeLookOutRight') ?? 0)) / 2

  const gazeAway = lookUp > 0.42 || lookDown > 0.48 || Math.max(lookLeft, lookRight) > 0.5
  return { yawDeg, pitchDeg, gazeAway, away: poseAway || gazeAway }
}

function updateBlinks(shapes: Map<string, number>, nowMs: number): number {
  const left = shapes.get('eyeBlinkLeft') ?? 0
  const right = shapes.get('eyeBlinkRight') ?? 0
  const score = (left + right) / 2

  if (!eyeClosed && score >= BLINK_CLOSE_SCORE) {
    eyeClosed = true
    eyeClosedAt = nowMs
  } else if (eyeClosed && score <= BLINK_OPEN_SCORE) {
    eyeClosed = false
    const duration = nowMs - eyeClosedAt
    if (duration >= BLINK_MIN_DURATION_MS && duration <= BLINK_MAX_DURATION_MS) {
      totalBlinks += 1
      lastBlinkAt = nowMs
      blinkTimestamps.push(nowMs)
    }
  }

  const cutoff = nowMs - 60_000
  while (blinkTimestamps.length > 0 && blinkTimestamps[0] < cutoff) {
    blinkTimestamps.shift()
  }
  return blinkTimestamps.length
}

function nextIntervalMs(): number {
  if (currentAppPhase === 'BREAK_COUNTDOWN' || currentAppPhase === 'ALERT') {
    return BREAK_INTERVAL_MS
  }
  if (!smoothedFacePresent) {
    return config.batterySave ? 900 : AWAY_INTERVAL_MS
  }
  if (config.blinkReminder) {
    return config.batterySave ? BLINK_BATTERY_MS : BLINK_ACTIVE_MS
  }
  return config.batterySave ? WORK_BATTERY_MS : WORK_FAST_MS
}

function scheduleNext(): void {
  if (phase !== 'running') return
  if (detectTimer !== null) {
    window.clearTimeout(detectTimer)
    detectTimer = null
  }
  detectTimer = window.setTimeout(() => {
    detectTimer = null
    detect()
  }, nextIntervalMs())
}

function detect(): void {
  if (phase !== 'running' || !landmarker || video.readyState < 2 || !video.videoWidth) {
    scheduleNext()
    return
  }
  if (inFlight) {
    scheduleNext()
    return
  }
  if (video.currentTime === lastVideoTime) {
    scheduleNext()
    return
  }

  inFlight = true
  try {
    lastVideoTime = video.currentTime
    const perfNow = Math.max(lastDetectTs + 1, performance.now())
    lastDetectTs = perfNow
    const result = landmarker.detectForVideo(video, perfNow)
    const nowMs = Date.now()
    const hasFace = (result.faceLandmarks?.length ?? 0) > 0

    if (hasFace) {
      missedFrames = 0
      presentFrames += 1
      if (presentFrames >= 1) smoothedFacePresent = true

      const shapes = blendshapeMap(result.faceBlendshapes?.[0])
      const { yawDeg, pitchDeg, gazeAway, away } = evaluateGazeAndPose(result, shapes)
      const blinksPerMin = updateBlinks(shapes, nowMs)

      if (away) {
        awayFrames += 1
        atScreenFrames = 0
        if (awayFrames >= 2) smoothedLookingAway = true
      } else {
        atScreenFrames += 1
        awayFrames = 0
        if (atScreenFrames >= 2) smoothedLookingAway = false
      }

      report({
        facePresent: smoothedFacePresent,
        lookingAway: smoothedLookingAway,
        yawDeg,
        pitchDeg,
        gazeAway,
        blinksPerMin,
        totalBlinks,
        lastBlinkAt,
        error: null
      })
    } else {
      presentFrames = 0
      missedFrames += 1
      eyeClosed = false
      if (missedFrames >= 2) {
        smoothedFacePresent = false
        smoothedLookingAway = false
        awayFrames = 0
        atScreenFrames = 0
      }

      const cutoff = nowMs - 60_000
      while (blinkTimestamps.length > 0 && blinkTimestamps[0] < cutoff) {
        blinkTimestamps.shift()
      }

      report({
        facePresent: smoothedFacePresent,
        lookingAway: smoothedLookingAway,
        gazeAway: false,
        blinksPerMin: blinkTimestamps.length,
        totalBlinks,
        lastBlinkAt,
        error: null
      })
    }
  } catch (error) {
    console.error('[vision] MediaPipe detection error', error)
  } finally {
    inFlight = false
    scheduleNext()
  }
}

function stopRunning(): void {
  phase = 'idle'
  if (detectTimer !== null) {
    window.clearTimeout(detectTimer)
    detectTimer = null
  }
  if (stream) {
    for (const track of stream.getVideoTracks()) track.stop()
    stream = null
  }
  video.srcObject = null
  lastVideoTime = -1
  smoothedFacePresent = false
  smoothedLookingAway = false
  missedFrames = 0
  presentFrames = 0
  awayFrames = 0
  atScreenFrames = 0
  eyeClosed = false
}

async function start(): Promise<void> {
  if (!vision) {
    console.error('[vision] preload bridge missing - cannot report to main')
    return
  }
  if (phase !== 'idle') return
  phase = 'starting'
  try {
    if (!(await ensureLandmarker())) {
      phase = 'idle'
      scheduleRetry()
      return
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 30 } },
      audio: false
    })
    video.srcObject = stream
    await video.play()

    phase = 'running'
    retries = 0
    console.log('[vision] camera stream started')
    report({ hasPermission: true, error: null })
    detect()
  } catch (error) {
    const name = error instanceof DOMException ? error.name : error instanceof Error ? error.name : 'unknown'
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[vision] camera start failed ${name}: ${message}`)
    const denied =
      error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')
    report({
      hasPermission: false,
      facePresent: false,
      lookingAway: false,
      error: denied ? 'Camera access was denied.' : `Camera could not be started: ${message || name}`
    })
    stopRunning()
    phase = 'idle'
    if (!denied) scheduleRetry()
  }
}

function scheduleRetry(): void {
  if (retryTimer !== null || retries >= MAX_START_RETRIES) return
  retries += 1
  retryTimer = window.setTimeout(() => {
    retryTimer = null
    void start()
  }, START_RETRY_MS)
}

vision?.ready()
vision?.onForceStart?.(() => void start())
vision?.onIdle?.(() => stopRunning())
vision?.onStart?.(() => {
  if (phase === 'idle') void start()
})
vision?.onPhase?.((p: string) => {
  currentAppPhase = p
  if (phase === 'running') scheduleNext()
})
vision?.onConfig?.((next: VisionConfig) => {
  config = { ...config, ...next }
})

void start()
