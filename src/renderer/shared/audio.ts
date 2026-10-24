import { useEffect, useRef } from 'react'
import type { MutableRefObject } from 'react'
import type { ChimeKind } from '@shared/types'

let context: AudioContext | null = null

function audio(): AudioContext {
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    context = new Ctor()
  }
  if (context.state === 'suspended') void context.resume()
  return context
}

function note(ctx: AudioContext, frequency: number, start: number, duration: number, volume: number): void {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(frequency, start)
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, volume), start + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(gain).connect(ctx.destination)
  osc.start(start)
  osc.stop(start + duration + 0.05)
}

/** Soft two-note alert and three-note completion chime, synthesized locally. */
export function playChime(kind: ChimeKind, volume: number): void {
  if (volume <= 0) return
  try {
    const ctx = audio()
    const now = ctx.currentTime + 0.02
    const v = Math.min(0.35, volume * 0.3)
    if (kind === 'alert') {
      note(ctx, 660, now, 0.35, v)
      note(ctx, 880, now + 0.22, 0.5, v)
    } else if (kind === 'lookaway') {
      // Two quick high taps so it reads as "hey, far away!", not an alarm.
      note(ctx, 988, now, 0.1, v * 1.15)
      note(ctx, 740, now + 0.14, 0.14, v * 1.15)
    } else {
      note(ctx, 587.33, now, 0.3, v)
      note(ctx, 739.99, now + 0.16, 0.3, v)
      note(ctx, 987.77, now + 0.32, 0.6, v)
    }
  } catch {
    // Audio is best effort; never break the UI over a chime.
  }
}

export function useChime(settingsRef: MutableRefObject<{ soundEnabled: boolean; volume: number } | null>): void {
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    const unsubscribe = window.api.onChime((kind) => {
      if (!mounted.current) return
      const settings = settingsRef.current
      if (!settings?.soundEnabled) return
      playChime(kind, settings.volume)
    })
    return () => {
      mounted.current = false
      unsubscribe()
    }
  }, [settingsRef])
}

export function pickRandom<T>(items: T[]): T | undefined {
  if (!items.length) return undefined
  return items[Math.floor(Math.random() * items.length)]
}
