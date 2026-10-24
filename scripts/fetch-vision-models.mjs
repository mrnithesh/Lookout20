// Downloads the face-api model weights once at build time so BlinkBuddy can
// serve them offline through the blinkbuddy-model:// protocol. The vision
// page never contacts the network at runtime.
// Run manually: npm run fetch:models
import fs from 'node:fs'
import path from 'node:path'

const CDN = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model/'
const OUT = path.resolve('resources/models/face-api')
// These names must match face-api.js 0.22.2's getDefaultModelName() values.
const NETS = ['tiny_face_detector_model', 'face_landmark_68_model']

fs.mkdirSync(OUT, { recursive: true })

for (const net of NETS) {
  const manifestUrl = `${CDN}${net}-weights_manifest.json`
  const res = await fetch(manifestUrl)
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${manifestUrl}`)
  const manifest = await res.json()
  fs.writeFileSync(
    path.join(OUT, `${net}-weights_manifest.json`),
    JSON.stringify(manifest, null, 2)
  )
  console.log(`saved ${net}-weights_manifest.json`)

  for (const group of manifest) {
    for (const rel of group.paths ?? []) {
      const shardRes = await fetch(CDN + rel)
      if (!shardRes.ok) throw new Error(`HTTP ${shardRes.status} fetching ${rel}`)
      fs.writeFileSync(path.join(OUT, rel), Buffer.from(await shardRes.arrayBuffer()))
      console.log(`saved ${rel}`)
    }
  }
}

console.log('Vision models ready in resources/models/face-api')
