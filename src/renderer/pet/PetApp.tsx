import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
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
import { DEFAULT_BLINK_MESSAGES, DEFAULT_REDIRECT_MESSAGES } from '@shared/defaults'
import { IconEye, IconPause, IconPlay, IconSettings, IconSkip, IconSnooze, IconVolume } from '@renderer/shared/Icons'

interface Bubble {
  group: MessageGroup
  raw: string
  sticky: boolean
  key: number
}

const RING_RADIUS = 58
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
  const [menuPinned, setMenuPinned] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [quadrant, setQuadrant] = useState<{ horizontal: 'left' | 'right'; vertical: 'top' | 'bottom' }>({
    horizontal: 'right',
    vertical: 'bottom'
  })

  const receivedAt = useRef(Date.now())
  const settingsRef = useRef<Settings | null>(null)
  const avatarRef = useRef<AvatarPack | null>(null)
  const stateRef = useRef<TimerSnapshot | null>(null)
  const bubbleRef = useRef<Bubble | null>(null)
  const bubbleTimer = useRef<number | null>(null)
  const hoverTimer = useRef<number | null>(null)
  const prevPhase = useRef<Phase | null>(null)
  const firstBubble = useRef(false)
  const bubbleSeq = useRef(0)
  const drag = useRef<{ offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean } | null>(null)

  useChime(settingsRef)

  const syncQuadrant = useCallback((s: Settings | null): void => {
    if (s?.petPosition) {
      const centerX = window.screenX + window.outerWidth / 2
      const centerY = window.screenY + window.outerHeight / 2
      const availW = window.screen.availWidth || 1280
      const availH = window.screen.availHeight || 720
      setQuadrant({
        horizontal: centerX < availW / 2 ? 'left' : 'right',
        vertical: centerY < availH / 2 ? 'top' : 'bottom'
      })
      return
    }
    const corner = s?.corner ?? 'bottom-right'
    setQuadrant({
      horizontal: corner === 'top-left' || corner === 'bottom-left' ? 'left' : 'right',
      vertical: corner === 'top-left' || corner === 'top-right' ? 'top' : 'bottom'
    })
  }, [])

  useEffect(() => {
    settingsRef.current = settings
    syncQuadrant(settings)
  }, [settings, syncQuadrant])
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
      syncQuadrant(data.settings)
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
  }, [syncQuadrant])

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
    const pool = pack.messages[group]?.length
      ? pack.messages[group]
      : group === 'redirect'
        ? DEFAULT_REDIRECT_MESSAGES
        : group === 'blink'
          ? DEFAULT_BLINK_MESSAGES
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
        if (restoreCounting && stateRef.current?.phase === 'BREAK_COUNTDOWN') showBubble('counting', 0)
      }, durationMs)
    }
  }

  useEffect(() => {
    return window.api.onNudge((event: PetNudgeEvent) => {
      if (event.kind === 'blink') {
        if (stateRef.current?.phase === 'WORKING' && !bubbleRef.current) {
          showBubble('blink', 4500)
        }
        return
      }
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
        if (current?.phase === 'WORKING' && !bubbleRef.current) showBubble('idle', 4200)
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
    else if (state.phase === 'HAPPY') showBubble('happy', 6000)
    else if (state.phase === 'SNOOZED') showBubble('snooze', 5000)
    else if (state.phase === 'PAUSED') showBubble('idle', 4000)
    else if (state.phase === 'WORKING' && previous && previous !== 'BREAK_COUNTDOWN') {
      showBubble('idle', 3500)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.phase, avatar?.id])

  useEffect(() => {
    if (!avatar) return
    const id = window.setInterval(() => {
      const current = stateRef.current
      if (current?.phase === 'WORKING' && !bubbleRef.current) showBubble('idle', 4500)
    }, 180_000)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar?.id])

  const enterControls = (): void => {
    if (hoverTimer.current) {
      window.clearTimeout(hoverTimer.current)
      hoverTimer.current = null
    }
    setHovered(true)
    window.api.setClickThrough(false)
  }

  const leaveControls = (): void => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current)
    hoverTimer.current = window.setTimeout(() => {
      hoverTimer.current = null
      setHovered(false)
    }, 240)
  }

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
    const leave = (): void => {
      setMenuPinned(false)
      leaveControls()
      window.api.setClickThrough(true)
    }
    document.addEventListener('mouseleave', leave)
    return () => {
      window.removeEventListener('mousemove', evaluate)
      document.removeEventListener('mouseleave', leave)
      if (frame) window.cancelAnimationFrame(frame)
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current)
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
      case 'ALERT':
        return 1
      case 'SNOOZED':
        return remainingMs / Math.max(1, 300_000)
      default:
        return 0
    }
  }, [state, remainingMs])

  const phase = state?.phase ?? 'WORKING'
  const avatarState = visualState(phase)
  const nudgeKind = bubble?.group === 'blink' ? 'blink' : bubble?.group === 'redirect' ? 'redirect' : null
  const motion = nudgeKind === 'redirect' ? 'tilt' : avatar?.motion[avatarState] ?? 'breathe'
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
    if ((event.target as HTMLElement).closest('.actions-dock')) return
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
    if (current.moved) {
      window.api.savePetPosition()
      syncQuadrant(settingsRef.current)
    } else {
      primaryAction()
    }
    try {
      ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
    } catch {
      /* pointer may already be released */
    }
  }

  const onContextMenu = (event: ReactMouseEvent): void => {
    event.preventDefault()
    setMenuPinned((prev) => !prev)
    enterControls()
  }

  const runAction = (fn: () => void): void => {
    setMenuPinned(false)
    fn()
  }

  if (!state || !avatar) {
    return <div className="pet-loading" />
  }

  const bubbleText = bubble ? resolve(bubble.raw) : ''
  const isCounting = phase === 'BREAK_COUNTDOWN'
  const showActions = hovered || menuPinned || dragging

  const snoozeAvailable = phase === 'ALERT' || phase === 'BREAK_COUNTDOWN' || phase === 'SNOOZED'
  const skipAvailable = phase === 'ALERT' || phase === 'BREAK_COUNTDOWN' || phase === 'SNOOZED' || phase === 'PAUSED'

  return (
    <div className={`pet-root phase-${phase.toLowerCase()} corner-${quadrant.vertical} corner-${quadrant.horizontal}`}>
      {bubble ? (
        <div key={bubble.key} className={`bubble bubble-${bubble.group} ${isCounting ? 'bubble-counting' : ''}`}>
          {isCounting ? (
            <div className="countdown">
              <span className="countdown-number">{secondsLeft}</span>
              <span className="countdown-unit">sec</span>
            </div>
          ) : null}
          <p className="bubble-text">{bubbleText}</p>
        </div>
      ) : null}

      <div
        className={`control-zone ${showActions ? 'show-actions' : ''} ${dragging ? 'dragging' : ''}`}
        data-interactive="true"
        onMouseEnter={enterControls}
        onMouseLeave={leaveControls}
      >
        <div
          className="actions-dock"
          data-interactive="true"
          aria-hidden={!showActions}
          onMouseEnter={enterControls}
          onMouseLeave={leaveControls}
        >
          <div className="actions" data-interactive="true">
            {phase === 'ALERT' || phase === 'WORKING' || phase === 'SNOOZED' ? (
              <button
                type="button"
                className="action primary"
                onClick={() => runAction(() => window.api.startBreak())}
                title="Start eye break"
              >
                <IconEye size={13} />
                <span>Break</span>
              </button>
            ) : null}
            {phase === 'PAUSED' ? (
              <button
                type="button"
                className="action primary"
                onClick={() => runAction(() => window.api.resume())}
                title="Resume timer"
              >
                <IconPlay size={13} />
                <span>Resume</span>
              </button>
            ) : null}
            {phase === 'WORKING' ? (
              <button
                type="button"
                className="action"
                onClick={() => runAction(() => window.api.pause())}
                title="Pause timer"
              >
                <IconPause size={13} />
              </button>
            ) : null}
            {snoozeAvailable ? (
              <button
                type="button"
                className="action"
                onClick={() => runAction(() => window.api.snooze())}
                title="Snooze 5 min"
              >
                <IconSnooze size={13} />
              </button>
            ) : null}
            {skipAvailable ? (
              <button
                type="button"
                className="action"
                onClick={() => runAction(() => window.api.skip())}
                title="Skip break"
              >
                <IconSkip size={13} />
              </button>
            ) : null}
            <button
              type="button"
              className="action"
              onClick={() => runAction(() => window.api.openSettings())}
              title="Preferences"
            >
              <IconSettings size={13} />
            </button>
          </div>
        </div>

        <div
          className="pet-stage"
          data-interactive="true"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onContextMenu={onContextMenu}
          title="Click to start break · drag to move · right-click for menu"
        >
          <svg className={`progress-ring ring-${phase.toLowerCase()}`} viewBox="0 0 128 128" aria-hidden="true">
            <circle className="ring-track" cx="64" cy="64" r={RING_RADIUS} />
            <circle
              className="ring-progress"
              cx="64"
              cy="64"
              r={RING_RADIUS}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, ringProgress)))}
            />
          </svg>
          <div className={`avatar-wrap motion-${motion}`} data-state={avatarState}>
            {streamImage ? (
              <img className="avatar-image" src={streamImage} alt={avatar.name} draggable={false} />
            ) : (
              <BuiltinAvatar id={avatar.id} state={avatarState} nudgeKind={nudgeKind} />
            )}
          </div>
          {settings && !settings.soundEnabled ? (
            <div className="muted-badge" title="Sound muted">
              <IconVolume size={11} muted />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
