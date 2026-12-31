import type { AvatarPack } from '@shared/types'

const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5]
]

function drawDitherWaveCard(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const step = 7
  const cols = Math.ceil(width / step)
  const rows = Math.ceil(height / step)

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * step + step * 0.5
      const y = row * step + step * 0.5
      const nx = x / width
      const ny = y / height

      // Sweep upward along the right third, leaving clean breathing room for text
      if (nx < 0.54) continue
      const centerY = 1.08 - Math.pow((nx - 0.52) / 0.52, 1.4) * 1.12
      const dist = ny - centerY
      const bayer = (BAYER_4[row % 4][col % 4] + 0.5) / 16

      let color = ''
      let strength = 0
      if (dist >= -0.22 && dist < -0.02) {
        const t = (dist + 0.22) / 0.2
        color = '#16263F'
        strength = t < 0.35 ? t / 0.35 : 1 - Math.max(0, (t - 0.78) / 0.22) * 0.35
      } else if (dist >= -0.02 && dist < 0.16) {
        const t = (dist + 0.02) / 0.18
        color = '#B04E31'
        strength = t < 0.25 ? 0.75 + t : 1 - Math.max(0, (t - 0.78) / 0.22) * 0.45
      } else if (dist >= 0.16 && dist < 0.34) {
        const t = (dist - 0.16) / 0.18
        color = '#CB8748'
        strength = Math.max(0, 1 - t * 1.15)
      } else {
        continue
      }

      if (strength <= bayer * 0.92 + 0.04) continue
      const r = step * (0.27 + 0.18 * Math.min(1, strength))
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawBuiltinBadge(ctx: CanvasRenderingContext2D, id: string, cx: number, cy: number): void {
  ctx.save()
  ctx.translate(cx, cy)
  if (id === 'dog') {
    ctx.fillStyle = '#9a5a32'
    ctx.beginPath()
    ctx.ellipse(-44, 6, 14, 26, 0.2, 0, Math.PI * 2)
    ctx.ellipse(44, 6, 14, 26, -0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d9a46d'
    ctx.beginPath()
    ctx.ellipse(0, 0, 44, 42, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f6e7d2'
    ctx.beginPath()
    ctx.ellipse(0, 14, 28, 20, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#16263f'
    ctx.beginPath()
    ctx.arc(-15, -4, 4.5, 0, Math.PI * 2)
    ctx.arc(15, -4, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(0, 8, 7, 5, 0, 0, Math.PI * 2)
    ctx.fill()
  } else if (id === 'blob') {
    ctx.fillStyle = '#cb8748'
    ctx.beginPath()
    ctx.ellipse(0, 4, 46, 40, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#16263f'
    ctx.beginPath()
    ctx.arc(-16, -2, 5, 0, Math.PI * 2)
    ctx.arc(16, -2, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#16263f'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, 8, 10, 0.15 * Math.PI, 0.85 * Math.PI)
    ctx.stroke()
  } else if (id === 'robot') {
    ctx.strokeStyle = '#5a6b80'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(0, -40)
    ctx.lineTo(0, -54)
    ctx.stroke()
    ctx.fillStyle = '#b04e31'
    ctx.beginPath()
    ctx.arc(0, -56, 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#e8dcc8'
    ctx.beginPath()
    ctx.roundRect(-44, -40, 88, 78, 18)
    ctx.fill()
    ctx.fillStyle = '#16263f'
    ctx.beginPath()
    ctx.roundRect(-34, -26, 68, 42, 10)
    ctx.fill()
    ctx.fillStyle = '#cb8748'
    ctx.beginPath()
    ctx.arc(-14, -6, 4.5, 0, Math.PI * 2)
    ctx.arc(14, -6, 4.5, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = '#d49a62'
    ctx.beginPath()
    ctx.moveTo(-40, -14)
    ctx.lineTo(-32, -50)
    ctx.lineTo(-8, -32)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(40, -14)
    ctx.lineTo(32, -50)
    ctx.lineTo(8, -32)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#ecc293'
    ctx.beginPath()
    ctx.ellipse(0, 4, 46, 38, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#16263f'
    ctx.beginPath()
    ctx.arc(-15, -2, 4.5, 0, Math.PI * 2)
    ctx.arc(15, -2, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#b04e31'
    ctx.beginPath()
    ctx.moveTo(-4, 7)
    ctx.lineTo(4, 7)
    ctx.lineTo(0, 12)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

export function drawShareCard(breaks: number, streak: number, avatar: AvatarPack): string {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  // Warm parchment ground
  ctx.fillStyle = '#f6e7d2'
  ctx.fillRect(0, 0, 1200, 630)

  // Elevated warm ivory frame
  ctx.save()
  ctx.fillStyle = '#fbf2e4'
  ctx.beginPath()
  ctx.roundRect(44, 44, 1112, 542, 22)
  ctx.fill()
  ctx.clip()

  // Authentic ordered-dither wave across right side
  drawDitherWaveCard(ctx, 1200, 630)

  // Companion medallion nestled into the wave
  ctx.fillStyle = '#f6e7d2'
  ctx.strokeStyle = 'rgba(22, 38, 63, 0.16)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(980, 290, 96, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  drawBuiltinBadge(ctx, avatar.builtin ? avatar.id : 'cat', 980, 290)

  ctx.fillStyle = '#943b22'
  ctx.font = '600 21px "Instrument Sans", -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText('Lookout20  ·  20-20-20', 104, 132)

  ctx.fillStyle = '#16263f'
  ctx.font = '700 64px "Familjen Grotesk", -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText(`I took ${breaks} eye ${breaks === 1 ? 'break' : 'breaks'}`, 104, 246)
  ctx.fillText('today.', 104, 318)

  ctx.fillStyle = '#5a544b'
  ctx.font = '400 25px "Instrument Sans", -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText(`${avatar.name} and I are giving our eyes a rest.`, 104, 380)

  // Streak pill in midnight navy with cream text
  ctx.fillStyle = '#16263f'
  ctx.beginPath()
  ctx.roundRect(104, 428, 224, 52, 999)
  ctx.fill()
  ctx.fillStyle = '#f6e7d2'
  ctx.font = '600 22px "Instrument Sans", -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(`${streak} day streak`, 216, 462)
  ctx.textAlign = 'left'

  ctx.fillStyle = '#5a544b'
  ctx.font = '400 19px "Instrument Sans", -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText('Every 20 minutes, look 20 feet away for 20 seconds.', 104, 526)

  // Subtle bottom palette bar signature
  ctx.fillStyle = '#16263f'
  ctx.fillRect(44, 576, 370, 10)
  ctx.fillStyle = '#b04e31'
  ctx.fillRect(414, 576, 370, 10)
  ctx.fillStyle = '#cb8748'
  ctx.fillRect(784, 576, 372, 10)

  ctx.restore()

  ctx.strokeStyle = 'rgba(22, 38, 63, 0.14)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(44, 44, 1112, 542, 22)
  ctx.stroke()

  return canvas.toDataURL('image/png')
}
