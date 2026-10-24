import * as faceapi from 'face-api.js'

interface VisionApi {
  update: (state: Record<string, unknown>) => void
  ready: () => void
  onForceStart: (callback: () => void) => () => void
}

const vision = (window as unknown as { vision?: VisionApi }).vision

const video = document.getElementById('video') as HTMLVideoElement

/** Bundled weights served by the main process - works fully offline. */
const LOCAL_MODELS = 'blinkbuddy-model://models/'
const DETECT_INTERVAL_MS = 1500
const START_RETRY_MS = 4000
const MAX_START_RETRIES = 3

let phase: 'idle' | 'starting' | 'running' = 'idle'
let detectTimer: number | null = null
let stream: MediaStream | null = null
let retries = 0
let retryTimer: number | null = null

function report(patch: Record<string, unknown>): void {
  vision?.update(patch)
}

async function loadModels(): Promise<boolean> {
  try {
    await faceapi.nets.tinyFaceDetector.loadFromUri(LOCAL_MODELS)
    await faceapi.nets.faceLandmark68Net.loadFromUri(LOCAL_MODELS)
    console.log('[vision] face models loaded from', LOCAL_MODELS)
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
  // Head-turn heuristic: the nose sits midway between the eyes when facing
  // the camera; turning away grows this offset relative to the eye span.
  const eyeCenterX = (leftEye[0].x + rightEye[3].x) / 2
  const eyeSpan = Math.abs(rightEye[3].x - leftEye[0].x) || 1
  const ratio = (nose[3].x - eyeCenterX) / eyeSpan
  return Math.abs(ratio) > 0.28
}

async function detect(): Promise<void> {
  if (phase !== 'running' || !video.videoWidth) return
  try {
    const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 })
    const result = await faceapi.detectSingleFace(video, options).withFaceLandmarks()
    if (result) {
      report({ facePresent: true, lookingAway: isLookingAway(result), error: null })
    } else {
      report({ facePresent: false, lookingAway: false, error: null })
    }
  } catch (error) {
    console.error('[vision] detection error', error)
  }
}

function stopRunning(): void {
  if (detectTimer !== null) {
    window.clearInterval(detectTimer)
    detectTimer = null
  }
  if (stream) {
    for (const track of stream.getVideoTracks()) track.stop()
    stream = null
  }
  video.srcObject = null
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
      video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 } },
      audio: false
    })
    video.srcObject = stream
    await video.play()

    phase = 'running'
    retries = 0
    console.log('[vision] camera stream started')
    report({ hasPermission: true, error: null })
    void detect()
    detectTimer = window.setInterval(() => void detect(), DETECT_INTERVAL_MS)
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
    // A permission denial is permanent until the user changes it; retrying
    // forever would just spam. Anything else may be transient.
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
vision?.onForceStart(() => void start())
void start()
