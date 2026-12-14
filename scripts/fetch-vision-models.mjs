// Downloads the MediaPipe Face Landmarker task model and copies the local
// WASM runtime from @mediapipe/tasks-vision so BlinkBuddy runs vision
// 100% offline through blinkbuddy-model:// with zero runtime network calls.
// Run manually: npm run fetch:models
import fs from 'node:fs'
import path from 'node:path'

const TASK_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const OUT = path.resolve('resources/models/mediapipe')
const WASM_OUT = path.join(OUT, 'wasm')
const WASM_SRC = path.resolve('node_modules/@mediapipe/tasks-vision/wasm')

fs.mkdirSync(WASM_OUT, { recursive: true })

// Copy WASM runtime files from node_modules
if (!fs.existsSync(WASM_SRC)) {
  throw new Error('Missing @mediapipe/tasks-vision WASM directory. Run npm install first.')
}
for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  const src = path.join(WASM_SRC, file)
  if (!fs.existsSync(src)) throw new Error(`Missing ${src}`)
  fs.copyFileSync(src, path.join(WASM_OUT, file))
  console.log(`copied wasm/${file}`)
}

// Download face_landmarker.task (~3.7 MB)
const taskTarget = path.join(OUT, 'face_landmarker.task')
console.log(`fetching ${TASK_URL} ...`)
const res = await fetch(TASK_URL)
if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${TASK_URL}`)
const buf = Buffer.from(await res.arrayBuffer())
fs.writeFileSync(taskTarget, buf)
console.log(`saved face_landmarker.task (${Math.round(buf.length / 1024)} KB)`)
console.log('MediaPipe vision assets ready in resources/models/mediapipe')
