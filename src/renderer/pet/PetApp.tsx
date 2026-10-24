import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type {
  AvatarPack,
  AvatarState,
  MessageGroup,
  PetNudgeEvent,
  Phase,
  Settings,
  TimerSnapshot
} from '@shared/types'
import { BuiltinAvatar } from '@renderer/shared/BuiltinAvatar'
import { useChime } from '@renderer/shared/audio'
import { DEFAULT_REDIRECT_MESSAGES } from '@shared/defaults'

interface Bubble {
  group: MessageGroup
  raw: string
  sticky: boolean
  key: number
}

const RING_RADIUS = 70
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function visualState(phase: Phase): AvatarState {
  switch (phase) {
    case 'ALERT':
      return 'alert'
    case 'BREAK_COUNTDOWN':
      return 'counting'
    case 'HAPPY':
      return 'happy'
    case 'PAUSED':
    case 'SNOOZED':
      return 'sleeping'
    default:
      return 'idle'
  }
}

function pick<T>(items: T[]): T | undefined {
  if (!items.length) return undefined
  return items[Math.floor(Math.random() * items.length)]
}

export function PetApp(): JSX.Element | null {
  const [avatar, setAvatar] = useState<AvatarPack | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [state, setState] = useState<TimerSnapshot | null>(null)
  const [clock, setClock] = useState(() => Date.now())
  const [bubble, setBubble] = useState<Bubble | null>(null)
  const [hovered, setHovered] = useState(false)
  const [dragging, setDragging] = useState(false)

  const receivedAt = useRef(Date.now())
  const settingsRef = useRef<Settings | null>(null)
  const avatarRef = useRef<AvatarPack | null>(null)
  const stateRef = useRef<TimerSnapshot | null>(null)
  const bubbleRef = useRef<Bubble | null>(null)
  const bubbleTimer = useRef<number | null>(null)
  const prevPhase = useRef<Phase | null>(null)
  const firstBubble = useRef(false)
  const bubbleSeq = useRef(0)
  const drag = useRef<{ offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean } | null>(null)

  useChime(settingsRef)

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])
  useEffect(() => {
    avatarRef.current = avatar
  }, [avatar])
  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    let cancelled = false
    void window.api.getBootstrap().then((data) => {
      if (cancelled) return
      setAvatar(data.avatar)
      avatarRef.current = data.avatar
      setSettings(data.settings)
      settingsRef.current = data.settings
      setState(data.state)
      stateRef.current = data.state
      receivedAt.current = Date.now()
    })
    const offState = window.api.onState((next) => {
      receivedAt.current = Date.now()
      stateRef.current = next
      setState(next)
    })
    const offSettings = window.api.onSettings((next) => {
      settingsRef.current = next
      setSettings(next)
    })
    const offAvatar = window.api.onAvatar((next) => {
      avatarRef.current = next
      setAvatar(next)
    })
    return () => {
      cancelled = true
      offState()
      offSettings()
      offAvatar()
    }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 100)
    return () => window.clearInterval(id)
  }, [])

  const remainingMs = state ? Math.max(0, state.remainingMs - (clock - receivedAt.current)) : 0
  const secondsLeft = Math.ceil(remainingMs / 1000)

  const clearBubble = (): void => {
    if (bubbleTimer.current) {
      window.clearTimeout(bubbleTimer.current)
      bubbleTimer.current = null
    }
    bubbleRef.current = null
    setBubble(null)
  }

  const showBubble = (group: MessageGroup, durationMs: number, restoreCounting = false): void => {
    const pack = avatarRef.current
    if (!pack) return
    // Packs made before the redirect group (rare) fall back to the share pool.
    const pool = pack.messages[group]?.length
      ? pack.messages[group]
      : group === 'redirect'
        ? DEFAULT_REDIRECT_MESSAGES
        : []
    const raw = pick(pool)
    if (!raw) return
    if (bubbleTimer.current) {
      window.clearTimeout(bubbleTimer.current)
      bubbleTimer.current = null
    }
    bubbleSeq.current += 1
    const next: Bubble = { group, raw, sticky: durationMs <= 0, key: bubbleSeq.current }
    bubbleRef.current = next
    setBubble(next)
    if (durationMs > 0) {
      bubbleTimer.current = window.setTimeout(() => {
        bubbleRef.current = null
        setBubble(null)
        bubbleTimer.current = null
        // A transient bubble over a running countdown hands the sticky
        // countdown bubble back, so the seconds stay visible.
        if (restoreCounting && stateRef.current?.phase === 'BREAK_COUNTDOWN') showBubble('counting', 0)
      }, durationMs)
    }
  }

  // Vision break events: the countdown is frozen/nagged while the user keeps
  // looking at the screen, and the pet is the voice of both. Holding shows a
  // sticky redirect bubble (with frozen digits); nudging refreshes it with a
  // short sound; releasing hands the counting bubble back.
  useEffect(() => {
    return window.api.onNudge((event: PetNudgeEvent) => {
      if (event.kind === 'release') {
        if (bubbleRef.current?.group === 'redirect') clearBubble()
        if (stateRef.current?.phase === 'BREAK_COUNTDOWN') showBubble('counting', 0)
        return
      }
      if (stateRef.current?.phase !== 'BREAK_COUNTDOWN') return
      if (event.kind === 'hold') {
        showBubble('redirect', 0)
        return
      }
      // kind === 'nudge': refresh the held bubble, or drop a transient nag
      // (transient only happens when holding is switched off).
      showBubble('redirect', bubbleRef.current?.group === 'redirect' ? 0 : 5000, true)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!state || !avatar) return
    if (firstBubble.current) return
    firstBubble.current = true
    if (state.phase === 'WORKING') {
      window.setTimeout(() => {
        const current = stateRef.current
        if (current?.phase === 'WORKING' && !bubbleRef.current) showBubble('idle', 5000)
      }, 2200)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, avatar])

  useEffect(() => {
    if (!state || !avatar) return
    if (prevPhase.current === state.phase) return
    const previous = prevPhase.current
    prevPhase.current = state.phase

    if (state.phase === 'ALERT') showBubble('alert', 9000)
    else if (state.phase === 'BREAK_COUNTDOWN') showBubble('counting', 0)
    else if (state.phase === 'HAPPY') showBubble('happy', 7000)
    else if (state.phase === 'SNOOZED') showBubble('snooze', 7000)
    else if (state.phase === 'PAUSED') showBubble('idle', 4500)
    else if (state.phase === 'WORKING' && previous && previous !== 'BREAK_COUNTDOWN') {
      showBubble('idle', 4000)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.phase, avatar?.id])

  useEffect(() => {
    if (!avatar) return
    const id = window.setInterval(() => {
      const current = stateRef.current
      if (current?.phase === 'WORKING' && !bubbleRef.current) showBubble('idle', 5000)
    }, 150_000)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar?.id])

  useEffect(() => {
    let frame = 0
    let last: boolean | null = null
    const evaluate = (event: MouseEvent): void => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const element = document.elementFromPoint(event.clientX, event.clientY)
        const interactive = Boolean(element?.closest('[data-interactive="true"]'))
        if (interactive !== last) {
          last = interactive
          window.api.setClickThrough(!interactive)
        }
      })
    }
    window.addEventListener('mousemove', evaluate)
    const leave = (): void => window.api.setClickThrough(true)
    document.addEventListener('mouseleave', leave)
    return () => {
      window.removeEventListener('mousemove', evaluate)
      document.removeEventListener('mouseleave', leave)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  const ringProgress = useMemo(() => {
    if (!state) return 0
    switch (state.phase) {
      case 'WORKING':
        return 1 - remainingMs / Math.max(1, state.workMs)
      case 'BREAK_COUNTDOWN':
        return remainingMs / Math.max(1, state.breakMs)
      case 'HAPPY':
        return 1
      case 'ALERT':
        return 1
      case 'SNOOZED':
        return remainingMs / Math.max(1, 300000)
      default:
        return 0
    }
  }, [state, remainingMs])

  const phase = state?.phase ?? 'WORKING'
  const avatarState = visualState(phase)
  const nudging = bubble?.group === 'redirect'
  const motion = nudging ? 'shake' : avatar?.motion[avatarState] ?? 'breathe'
  const streamImage = avatar && !avatar.builtin ? avatar.states[avatarState] ?? avatar.fallback : null

  const resolve = (raw: string): string =>
    raw
      .replace(/\{name\}/g, avatar?.name ?? 'Buddy')
      .replace(/\{streak\}/g, String(state?.streak ?? 0))
      .replace(/\{seconds\}/g, String(secondsLeft))

  const primaryAction = (): void => {
    if (phase === 'ALERT' || phase === 'WORKING' || phase === 'SNOOZED') window.api.startBreak()
    else if (phase === 'PAUSED') window.api.resume()
  }

  const onPointerDown = (event: ReactPointerEvent): void => {
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('button')) return
    drag.current = {
      offsetX: event.clientX,
      offsetY: event.clientY,
      startX: event.screenX,
      startY: event.screenY,
      moved: false
    }
    setDragging(true)
    window.api.setClickThrough(false)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent): void => {
    const current = drag.current
    if (!current) return
    if (Math.abs(event.screenX - current.startX) + Math.abs(event.screenY - current.startY) > 4) {
      current.moved = true
    }
    window.api.movePet(event.screenX - current.offsetX, event.screenY - current.offsetY)
  }

  const endDrag = (event: ReactPointerEvent): void => {
    const current = drag.current
    if (!current) return
    drag.current = null
    setDragging(false)
    window.api.savePetPosition()
    if (!current.moved) primaryAction()
    try {
      ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
    } catch {
      /* pointer may already be released */
    }
  }

  if (!state || !avatar) {
    return <div className="pet-loading" />
  }

  const bubbleText = bubble ? resolve(bubble.raw) : ''
  const isCounting = phase === 'BREAK_COUNTDOWN'
  const showActions = hovered || dragging

  const snoozeAvailable = phase === 'ALERT' || phase === 'BREAK_COUNTDOWN' || phase === 'SNOOZED'
  const skipAvailable = phase === 'ALERT' || phase === 'BREAK_COUNTDOWN' || phase === 'SNOOZED' || phase === 'PAUSED'

  return (
    <div className={`pet-root phase-${phase.toLowerCase()}`}>
      {bubble ? (
        <div key={bubble.key} className={`bubble bubble-${bubble.group} ${isCounting ? 'bubble-counting' : ''}`}>
          {isCounting ? (
            <div className="countdown">
              <span className="countdown-number">{secondsLeft}</span>
              <span className="countdown-unit">seconds</span>
            </div>
          ) : null}
          <p className="bubble-text">{bubbleText}</p>
        </div>
      ) : null}

      <div
        className={`control-zone ${showActions ? 'show-actions' : ''} ${dragging ? 'dragging' : ''}`}
        data-interactive="true"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div className="actions" aria-hidden={!showActions}>
          {phase === 'ALERT' || phase === 'WORKING' || phase === 'SNOOZED' ? (
            <button type="button" className="action primary" onClick={() => window.api.startBreak()} title="Start a 20 second eye break">
              <span aria-hidden="true">👀</span> Start break
            </button>
          ) : null}
          {phase === 'PAUSED' ? (
            <button type="button" className="action primary" onClick={() => window.api.resume()}>
              <span aria-hidden="true">▶</span> Resume
            </button>
          ) : null}
          {phase === 'WORKING' ? (
            <button type="button" className="action" onClick={() => window.api.pause()}>
              <span aria-hidden="true">⏸</span> Pause
            </button>
          ) : null}
          {snoozeAvailable ? (
            <button type="button" className="action" onClick={() => window.api.snooze()}>
              <span aria-hidden="true">💤</span> Snooze 5m
            </button>
          ) : null}
          {skipAvailable ? (
            <button type="button" className="action" onClick={() => window.api.skip()}>
              <span aria-hidden="true">⏭</span> Skip
            </button>
          ) : null}
          <button type="button" className="action" onClick={() => window.api.openSettings()}>
            <span aria-hidden="true">⚙</span> Settings
          </button>
        </div>

        <div
          className="pet-stage"
          data-interactive="true"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Drag to move · click for a break"
        >
          <svg className={`progress-ring ring-${phase.toLowerCase()}`} viewBox="0 0 156 156" aria-hidden="true">
            <circle className="ring-track" cx="78" cy="78" r={RING_RADIUS} />
            <circle
              className="ring-progress"
              cx="78"
              cy="78"
              r={RING_RADIUS}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, ringProgress)))}
            />
          </svg>
          <div className={`avatar-wrap motion-${motion}`} data-state={avatarState}>
            {streamImage ? (
              <img className="avatar-image" src={streamImage} alt={avatar.name} draggable={false} />
            ) : (
              <BuiltinAvatar id={avatar.id} state={avatarState} />
            )}
          </div>
          {phase === 'HAPPY' ? <div className="praise" aria-hidden="true">✦ ✦</div> : null}
        </div>
      </div>

      {settings && !settings.soundEnabled ? <div className="muted-badge" title="Sound is off">🔇</div> : null}
    </div>
  )
}
