import { useMemo } from 'react'

interface DitherDot {
  x: number
  y: number
  r: number
  color: string
  opacity: number
}

// 4x4 Bayer ordered dither matrix normalized to [0, 1)
const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5]
]

interface DitherWaveProps {
  width?: number
  height?: number
  step?: number
  className?: string
  variant?: 'corner' | 'ribbon' | 'band'
}

/**
 * Deterministic ordered-dither wave motif echoing the Dither 03 palette
 * (#16263F midnight navy -> #B04E31 terracotta -> #CB8748 warm ochre).
 */
export function DitherWave({
  width = 224,
  height = 72,
  step = 5,
  className,
  variant = 'ribbon'
}: DitherWaveProps): JSX.Element {
  const dots = useMemo<DitherDot[]>(() => {
    const out: DitherDot[] = []
    const cols = Math.ceil(width / step)
    const rows = Math.ceil(height / step)

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * step + step * 0.5
        const y = row * step + step * 0.5
        const nx = x / width
        const ny = y / height

        let dist: number
        if (variant === 'corner') {
          // Graceful sweeping arc rising across the top-right corner
          const centerY = 0.72 - Math.pow(nx, 1.35) * 0.78
          dist = ny - centerY
        } else if (variant === 'band') {
          // Gentle horizontal sweep across the full width
          const centerY = 0.64 - Math.pow(nx, 1.6) * 0.42
          dist = ny - centerY
        } else {
          // Compact sidebar ribbon sweeping smoothly bottom-left to top-right
          const centerY = 0.76 - Math.pow(nx, 1.4) * 0.52
          dist = ny - centerY
        }

        // Band ranges: navy -> terracotta -> ochre
        const bayer = (BAYER_4[row % 4][col % 4] + 0.5) / 16
        let color = ''
        let strength = 0

        if (dist >= -0.26 && dist < -0.02) {
          // Midnight navy upper band
          const t = (dist + 0.26) / 0.24
          color = '#16263F'
          strength = t < 0.35 ? t / 0.35 : 1 - Math.max(0, (t - 0.78) / 0.22) * 0.35
        } else if (dist >= -0.02 && dist < 0.22) {
          // Terracotta middle band
          const t = (dist + 0.02) / 0.24
          color = '#B04E31'
          strength = t < 0.25 ? 0.75 + t : 1 - Math.max(0, (t - 0.78) / 0.22) * 0.45
        } else if (dist >= 0.22 && dist < 0.46) {
          // Warm ochre dissolving band
          const t = (dist - 0.22) / 0.24
          color = '#CB8748'
          strength = Math.max(0, 1 - t * 1.1)
        } else {
          continue
        }

        if (strength <= bayer * 0.92 + 0.04) continue

        // Slightly taper edge dot radii for an authentic printed halftone feel
        const r = step * (0.28 + 0.2 * Math.min(1, strength))
        const opacity = 0.78 + 0.22 * Math.min(1, strength)
        out.push({ x, y, r: Number(r.toFixed(2)), color, opacity: Number(opacity.toFixed(2)) })
      }
    }

    return out
  }, [width, height, step, variant])

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={d.color} fillOpacity={d.opacity} />
      ))}
    </svg>
  )
}
