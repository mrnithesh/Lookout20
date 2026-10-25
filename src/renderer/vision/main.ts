import * as faceapi from 'face-api.js'

interface VisionApi {
  update: (state: Record<string, unknown>) => void
  ready: () => void
  onForceStart: (callback: () => void) => () => void
  onIdle?: (callback: () => void) => () => void
  onStart?: (callback: () => void) => () => void
  onPhase?: (callback: (phase: string) => void) => () => void
}

const vision = (window as unknown as { vision?: VisionApi }).vision

const video = document.getElementById('video') as HTMLVideoElement

/** Bundled weights served by the main process - works fully offline. */
const LOCAL_MODELS = 'blinkbuddy-model://models/'
const START_RETRY_MS = 4000
const MAX_START_RETRIES = 3
const PROFILE = Boolean((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.BLINKBUDDY_VISION_PROFILE)

const BASE_INTERVAL_MS = 1500
const FAST_INTERVAL_MS = 750
const SLOW_INTERVAL_MS = 2000
const BREAK_INTERVAL_MS = 800

let phase: 'idle' | 'starting' | 'running' = 'idle'
let detectTimer: number | null = null
let stream: MediaStream | null = null
let retries = 0
let retryTimer: number | null = null
let inFlight = false
let frameCallbackId: number | null = null
let lastFrameTime = 0
let intervalMs = BASE_INTERVAL_MS
let consecutiveSame = 0
let lastResultKey = ''
let batterySave = true
let profileCount = 0
let currentAppPhase = ''

function report(patch: Record<string, unknown>): void {
  vision?.update(patch)
}

async function loadModels(): Promise<boolean> {
  try {
    await faceapi.nets.tinyFaceDetector.loadFromUri(LOCAL_MODELS)
    await faceapi.nets.faceLandmark68Net.loadFromUri(LOCAL_MODELS)
    if (PROFILE) console.log('[vision][profile] face models loaded from', LOCAL_MODELS)
    else console.log('[vision] face models loaded from', LOCAL_MODELS)
    return true
  } catch (error) {
    console.error('[vision] bundled models failed to load', error)
    report({
      facePresent: false,
      lookingAway: false,
      error: 'Bundled face models could not be loaded. Run: npm run fetch:models'
    })
    return false
  }
}

function isLookingAway(
  detection: faceapi.WithFaceLandmarks<{ detection: faceapi.FaceDetection }, faceapi.FaceLandmarks68>
): boolean {
  const landmarks = detection.landmarks
  const nose = landmarks.getNose()
  const leftEye = landmarks.getLeftEye()
  const rightEye = landmarks.getRightEye()
  if (nose.length < 4 || leftEye.length < 4 || rightEye.length < 4) return false
  const eyeCenterX = (leftEye[0].x + rightEye[3].x) / 2
  const eyeSpan = Math.abs(rightEye[3].x - leftEye[0].x) || 1
  const yawRatio = (nose[3].x - eyeCenterX) / eyeSpan
  // Also check pitch - looking down at phone/laptop can look different
  const eyeCenterY = (leftEye[0].y + rightEye[3].y) / 2
  const noseY = nose[3].y
  const pitchRatio = (noseY - eyeCenterY) / (eyeSpan || 1)
  return Math.abs(yawRatio) > 0.32 || pitchRatio > 0.25
}

function scheduleNext(): void {
  if (phase !== 'running') return
  if (detectTimer !== null) {
    window.clearTimeout(detectTimer)
    detectTimer = null
  }
  detectTimer = window.setTimeout(() => {
    detectTimer = null
    void detect()
  }, intervalMs)
}

function setIntervalAdaptive(nextInterval: number): void {
  let effective = nextInterval
  if (currentAppPhase === 'BREAK_COUNTDOWN' || currentAppPhase === 'ALERT') effective = BREAK_INTERVAL_MS
  if (batterySave && currentAppPhase !== 'BREAK_COUNTDOWN' && currentAppPhase !== 'ALERT') effective = nextInterval * 1.3
  intervalMs = Math.max(600, effective)
  if (PROFILE && profileCount % 15 === 0) {
    console.log(`[vision][profile] cadence interval=${intervalMs}ms batterySave=${batterySave} appPhase=${currentAppPhase}`)
  }
}

async function detect(): Promise<void> {
  if (phase !== 'running' || !video.videoWidth) {
    scheduleNext()
    return
  }
  if (inFlight) {
    scheduleNext()
    return
  }
  inFlight = true
  const startAt = performance.now()
  try {
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.4 })
    const result = await faceapi.detectSingleFace(video, options).withFaceLandmarks()
    const endAt = performance.now()
    if (PROFILE) {
      profileCount += 1
      if (profileCount % 10 === 0) {
        console.log(`[vision][profile] inference=${Math.round(endAt - startAt)}ms`)
      }
    }
    if (result) {
      const away = isLookingAway(result)
      report({ facePresent: true, lookingAway: away, error: null })
      const key = `f:${away ? 1 : 0}`
      if (key === lastResultKey) consecutiveSame += 1
      else {
        consecutiveSame = 1
        lastResultKey = key
      }
      if (currentAppPhase === 'BREAK_COUNTDOWN' || currentAppPhase === 'ALERT') setIntervalAdaptive(BREAK_INTERVAL_MS)
      else if (consecutiveSame >= 3) setIntervalAdaptive(SLOW_INTERVAL_MS)
      else setIntervalAdaptive(FAST_INTERVAL_MS)
    } else {
      report({ facePresent: false, lookingAway: false, error: null })
      const key = 'n'
      if (key === lastResultKey) consecutiveSame += 1
      else {
        consecutiveSame = 1
        lastResultKey = key
      }
      setIntervalAdaptive(FAST_INTERVAL_MS)
    }
  } catch (error) {
    console.error('[vision] detection error', error)
    consecutiveSame = 0
    setIntervalAdaptive(FAST_INTERVAL_MS)
  } finally {
    inFlight = false
    scheduleNext()
  }
}

function onFrame(): void {
  const now = performance.now()
  if (now - lastFrameTime >= intervalMs && phase === 'running' && !inFlight) {
    lastFrameTime = now
    void detect()
  }
  if (phase === 'running' && 'requestVideoFrameCallback' in video) {
    frameCallbackId = (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => number }).requestVideoFrameCallback(() => onFrame())
  }
}

function stopRunning(): void {
  phase = 'idle'
  if (detectTimer !== null) {
    window.clearTimeout(detectTimer)
    detectTimer = null
  }
  if (frameCallbackId !== null && 'cancelVideoFrameCallback' in video) {
    try {
      (video as HTMLVideoElement & { cancelVideoFrameCallback: (id: number) => void }).cancelVideoFrameCallback(frameCallbackId)
    } catch {}
    frameCallbackId = null
  }
  if (stream) {
    for (const track of stream.getVideoTracks()) track.stop()
    stream = null
  }
  video.srcObject = null
  consecutiveSame = 0
  lastResultKey = ''
}

async function start(): Promise<void> {
  if (!vision) {
    console.error('[vision] preload bridge missing - cannot report to main')
    return
  }
  if (phase !== 'idle') return
  phase = 'starting'
  try {
    if (!(await loadModels())) {
      phase = 'idle'
      scheduleRetry()
      return
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 5, max: 8 } },
      audio: false
    })
    video.srcObject = stream
    await video.play()

    phase = 'running'
    retries = 0
    intervalMs = FAST_INTERVAL_MS
    consecutiveSame = 0
    lastResultKey = ''
    console.log('[vision] camera stream started')
    report({ hasPermission: true, error: null })
    lastFrameTime = performance.now()
    void detect()
    if ('requestVideoFrameCallback' in video) {
      frameCallbackId = (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => number }).requestVideoFrameCallback(() => onFrame())
    } else {
      scheduleNext()
    }
  } catch (error) {
    const name = error instanceof DOMException ? error.name : error instanceof Error ? error.name : 'unknown'
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[vision] camera start failed ${name}: ${message}`)
    const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')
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
try {
  const api = (globalThis as any).api
  if (api && api.onSettings) {
    api.onSettings((settings: any) => {
      if (settings?.vision?.batterySave !== undefined) batterySave = Boolean(settings.vision.batterySave)
    })
  }
} catch {}
try {
  const vapi = (window as any).vision
  if (vapi && typeof vapi.onIdle === 'function') {
    vapi.onIdle(() => {
      stopRunning()
    })
  }
  if (vapi && typeof vapi.onStart === 'function') {
    vapi.onStart(() => {
      if (phase === 'idle') void start()
    })
  }
  if (vapi && typeof vapi.onPhase === 'function') {
    vapi.onPhase((p: string) => {
      currentAppPhase = p
      if (phase === 'running') {
        if (p === 'BREAK_COUNTDOWN' || p === 'ALERT') setIntervalAdaptive(BREAK_INTERVAL_MS)
        else setIntervalAdaptive(FAST_INTERVAL_MS)
      }
    })
  }
} catch {}
void start()
