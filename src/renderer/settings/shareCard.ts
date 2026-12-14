import type { AvatarPack } from '@shared/types'

function drawBuiltinBadge(ctx: CanvasRenderingContext2D, id: string, cx: number, cy: number): void {
  ctx.save()
  ctx.translate(cx, cy)
  if (id === 'dog') {
    ctx.fillStyle = '#b47445'
    ctx.beginPath()
    ctx.ellipse(-44, 6, 14, 26, 0.2, 0, Math.PI * 2)
    ctx.ellipse(44, 6, 14, 26, -0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#e5b884'
    ctx.beginPath()
    ctx.ellipse(0, 0, 44, 42, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f8e6ce'
    ctx.beginPath()
    ctx.ellipse(0, 14, 28, 20, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#2d241e'
    ctx.beginPath()
    ctx.arc(-15, -4, 4.5, 0, Math.PI * 2)
    ctx.arc(15, -4, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(0, 8, 7, 5, 0, 0, Math.PI * 2)
    ctx.fill()
  } else if (id === 'blob') {
    ctx.fillStyle = '#48b89f'
    ctx.beginPath()
    ctx.ellipse(0, 4, 46, 40, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#123830'
    ctx.beginPath()
    ctx.arc(-16, -2, 5, 0, Math.PI * 2)
    ctx.arc(16, -2, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#123830'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, 8, 10, 0.15 * Math.PI, 0.85 * Math.PI)
    ctx.stroke()
  } else if (id === 'robot') {
    ctx.strokeStyle = '#6e7f91'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(0, -40)
    ctx.lineTo(0, -54)
    ctx.stroke()
    ctx.fillStyle = '#2d6a56'
    ctx.beginPath()
    ctx.arc(0, -56, 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#cfd9e3'
    ctx.beginPath()
    ctx.roundRect(-44, -40, 88, 78, 18)
    ctx.fill()
    ctx.fillStyle = '#182430'
    ctx.beginPath()
    ctx.roundRect(-34, -26, 68, 42, 10)
    ctx.fill()
    ctx.fillStyle = '#6ee7b7'
    ctx.beginPath()
    ctx.arc(-14, -6, 4.5, 0, Math.PI * 2)
    ctx.arc(14, -6, 4.5, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = '#eab67c'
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
    ctx.fillStyle = '#f5cb98'
    ctx.beginPath()
    ctx.ellipse(0, 4, 46, 38, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#2f241d'
    ctx.beginPath()
    ctx.arc(-15, -2, 4.5, 0, Math.PI * 2)
    ctx.arc(15, -2, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d9777f'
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

  // Clean alabaster paper canvas
  ctx.fillStyle = '#f6f6f3'
  ctx.fillRect(0, 0, 1200, 630)

  // Elevated card
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#e4e4df'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(48, 48, 1104, 534, 24)
  ctx.fill()
  ctx.stroke()

  // Subtle pine corner badge
  ctx.fillStyle = '#eef5f2'
  ctx.beginPath()
  ctx.arc(960, 290, 115, 0, Math.PI * 2)
  ctx.fill()
  drawBuiltinBadge(ctx, avatar.builtin ? avatar.id : 'cat', 960, 290)

  ctx.fillStyle = '#2d6a56'
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif'
  ctx.fillText('BlinkBuddy  ·  20-20-20', 108, 134)

  ctx.fillStyle = '#18181b'
  ctx.font = '700 60px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif'
  ctx.fillText(`I took ${breaks} eye ${breaks === 1 ? 'break' : 'breaks'}`, 108, 250)
  ctx.fillText('today.', 108, 322)

  ctx.fillStyle = '#6b6b65'
  ctx.font = '400 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif'
  ctx.fillText(`${avatar.name} and I are giving our eyes a rest.`, 108, 388)

  // Streak pill
  ctx.fillStyle = '#eef5f2'
  ctx.beginPath()
  ctx.roundRect(108, 444, 230, 52, 999)
  ctx.fill()
  ctx.fillStyle = '#2d6a56'
  ctx.font = '600 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif'
  ctx.fillText(`${streak} day streak`, 142, 478)

  ctx.fillStyle = '#8c8c85'
  ctx.font = '400 20px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif'
  ctx.fillText('Every 20 minutes, look 20 feet away for 20 seconds.', 370, 477)

  return canvas.toDataURL('image/png')
}
