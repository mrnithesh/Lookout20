/**
 * Generates Lookout20's app icon and tray icon as PNGs (and a 256px ICO)
 * with no external image dependencies.
 *
 * Run with: npm run icons
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii')
  const body = Buffer.concat([typeBuffer, data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([length, body, crc])
}

function encodePng(size, pixelAt) {
  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixelAt(x, y)
      const offset = y * stride + 1 + x * 4
      raw[offset] = r
      raw[offset + 1] = g
      raw[offset + 2] = b
      raw[offset + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

function mix(a, b, t) {
  return a + (b - a) * t
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value))
}

/** Normalised icon artwork in [0,1] coordinates. */
function shade(u, v) {
  const margin = 0.035
  const radius = 0.235
  const cx = Math.abs(u - 0.5) - (0.5 - margin) + radius
  const cy = Math.abs(v - 0.5) - (0.5 - margin) + radius
  const outside = Math.hypot(Math.max(cx, 0), Math.max(cy, 0))
  const inside = Math.min(Math.max(cx, cy), 0)
  const boxDistance = outside + inside - radius
  if (boxDistance > 0) return [0, 0, 0, 0]

  // Botanical pine gradient
  const t = clamp01((u + v) / 2)
  const r = Math.round(mix(56, 36, t))
  const g = Math.round(mix(132, 85, t))
  const b = Math.round(mix(106, 69, t))
  let out = [r, g, b, 255]

  const paint = (hit, color) => {
    if (hit) out = color
  }

  // Eyes
  const eye = (ex) => {
    const dx = (u - ex) / 0.074
    const dy = (v - 0.465) / 0.105
    return dx * dx + dy * dy <= 1
  }
  const pupil = (ex) => {
    const dx = (u - ex) / 0.03
    const dy = (v - 0.48) / 0.052
    return dx * dx + dy * dy <= 1
  }
  paint(eye(0.375) || eye(0.625), [248, 252, 252, 255])
  paint(pupil(0.375) || pupil(0.625), [12, 32, 42, 255])
  paint(Math.hypot(u - 0.357, v - 0.452) < 0.016 || Math.hypot(u - 0.607, v - 0.452) < 0.016, [255, 255, 255, 255])

  // Smile
  const dx = u - 0.5
  const dy = v - 0.585
  const dist = Math.hypot(dx, dy)
  const angle = Math.atan2(dy, dx)
  if (Math.abs(dist - 0.155) < 0.019 && angle > 0.32 && angle < Math.PI - 0.32) {
    out = [255, 255, 255, 235]
  }

  // Cheeks
  const cheek = (ex, ey) => Math.hypot((u - ex) / 0.06, (v - ey) / 0.032) <= 1
  paint(cheek(0.29, 0.59) || cheek(0.71, 0.59), [255, 179, 184, 180])

  return out
}

function renderPng(size, samples = 4) {
  return encodePng(size, (x, y) => {
    let r = 0
    let g = 0
    let b = 0
    let a = 0
    for (let sy = 0; sy < samples; sy++) {
      for (let sx = 0; sx < samples; sx++) {
        const [pr, pg, pb, pa] = shade((x + (sx + 0.5) / samples) / size, (y + (sy + 0.5) / samples) / size)
        const alpha = pa / 255
        r += pr * alpha
        g += pg * alpha
        b += pb * alpha
        a += alpha
      }
    }
    const count = samples * samples
    if (a === 0) return [0, 0, 0, 0]
    return [Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round((a / count) * 255)]
  })
}

function encodeIco(png) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(1, 4)
  const entry = Buffer.alloc(16)
  entry[0] = 0 // 256
  entry[1] = 0 // 256
  entry[2] = 0
  entry[3] = 0
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(22, 12)
  return Buffer.concat([header, entry, png])
}

mkdirSync(join(root, 'build'), { recursive: true })
mkdirSync(join(root, 'resources'), { recursive: true })

writeFileSync(join(root, 'build', 'icon.png'), renderPng(512))
writeFileSync(join(root, 'build', 'icon.ico'), encodeIco(renderPng(256)))
writeFileSync(join(root, 'resources', 'tray.png'), renderPng(32, 6))
console.log('Generated build/icon.png, build/icon.ico and resources/tray.png')
