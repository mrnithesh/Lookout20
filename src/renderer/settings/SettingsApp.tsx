import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, DragEvent as ReactDragEvent } from 'react'
import type {
  AvatarPack,
  Bootstrap,
  Corner,
  MessageGroup,
  Phase,
  Settings,
  TimerSnapshot,
  VisionState
} from '@shared/types'
import { MESSAGE_GROUPS } from '@shared/types'
import { BuiltinAvatar } from '@renderer/shared/BuiltinAvatar'
import { playChime } from '@renderer/shared/audio'

const GROUP_LABELS: Record<MessageGroup, string> = {
  alert: 'Break reminder',
  counting: 'Countdown',
  happy: 'Finished',
  snooze: 'Snoozed',
  idle: 'Idle chatter',
  redirect: 'Stay-at-screen nudges',
  blink: 'Blink reminders'
}

const PHASE_LABELS: Record<Phase, string> = {
  WORKING: 'Working',
  ALERT: 'Break due',
  BREAK_COUNTDOWN: 'Eye break',
  HAPPY: 'Nice work',
  PAUSED: 'Paused',
  SNOOZED: 'Snoozed'
}

const CORNERS: { value: Corner; label: string; glyph: string }[] = [
  { value: 'top-left', label: 'Top left', glyph: '↖' },
  { value: 'top-right', label: 'Top right', glyph: '↗' },
  { value: 'bottom-left', label: 'Bottom left', glyph: '↙' },
  { value: 'bottom-right', label: 'Bottom right', glyph: '↘' }
]

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${`${seconds}`.padStart(2, '0')}`
}

function AvatarPreview({ pack }: { pack: AvatarPack }): JSX.Element {
  if (pack.builtin) return <BuiltinAvatar id={pack.id} state="idle" />
  const src = pack.states.idle ?? pack.fallback
  if (!src) return <div className="avatar-placeholder">?</div>
  return <img src={src} alt={pack.name} draggable={false} />
}

function Toggle({
  label,
  hint,
  checked,
  onChange
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
}): JSX.Element {
  return (
    <label className="toggle-row">
      <span className="toggle-copy">
        <span className="toggle-label">{label}</span>
        {hint ? <span className="toggle-hint">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`switch ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
      </button>
    </label>
  )
}

function NumberField({
  value,
  min,
  max,
  suffix,
  onCommit
}: {
  value: number
  min: number
  max: number
  suffix: string
  onCommit: (value: number) => void
}): JSX.Element {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])

  const commit = (): void => {
    const parsed = Number(draft)
    const next = Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : value
    setDraft(String(next))
    if (next !== value) onCommit(next)
  }

  return (
    <span className="number-field">
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
        }}
      />
      <span className="number-suffix">{suffix}</span>
    </span>
  )
}

function RangeField({
  value,
  min,
  max,
  step = 1,
  onChange
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
}): JSX.Element {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = useCallback(() => {
    if (draft !== value) onChange(draft)
  }, [draft, value, onChange])

  return (
    <input
      className="range"
      type="range"
      min={min}
      max={max}
      step={step}
      value={draft}
      onChange={(event) => setDraft(Number(event.target.value))}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
      style={{ '--fill': `${((draft - min) / (max - min)) * 100}%` } as CSSProperties}
    />
  )
}

function MessageEditor({
  group,
  pack,
  overrides,
  onSave
}: {
  group: MessageGroup
  pack: AvatarPack
  overrides: string[] | undefined
  onSave: (lines: string[]) => void
}): JSX.Element {
  const initial = (overrides && overrides.length ? overrides : pack.messages[group]).join('\n')
  const [draft, setDraft] = useState(initial)
  const [savedAt, setSavedAt] = useState<string | null>(null)

  useEffect(() => {
    setDraft(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack.id, group])

  const commit = (): void => {
    const lines = draft
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 50)
    onSave(lines)
    setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
  }

  return (
    <div className="message-editor">
      <div className="message-meta">
        <span>One message per line. A random line is picked each time.</span>
        {savedAt ? <span className="saved-note">Saved {savedAt}</span> : null}
      </div>
      <textarea
        value={draft}
        spellCheck={false}
        rows={5}
        placeholder={`Messages for “${GROUP_LABELS[group]}”`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
      />
      <div className="message-footer">
        <span className="placeholder-help">
          Placeholders: <code>{'{name}'}</code> <code>{'{streak}'}</code> <code>{'{seconds}'}</code>
        </span>
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setDraft(pack.messages[group].join('\n'))
            onSave([])
            setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
          }}
        >
          Restore defaults
        </button>
      </div>
    </div>
  )
}

function drawShareCard(breaks: number, streak: number, petName: string): string {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const gradient = ctx.createLinearGradient(0, 0, 1200, 630)
  gradient.addColorStop(0, '#062c33')
  gradient.addColorStop(0.55, '#0b3b3c')
  gradient.addColorStop(1, '#0d2a45')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1200, 630)

  ctx.fillStyle = 'rgba(52, 211, 153, 0.12)'
  ctx.beginPath()
  ctx.arc(1010, 120, 240, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(56, 189, 248, 0.08)'
  ctx.beginPath()
  ctx.arc(120, 580, 260, 0, Math.PI * 2)
  ctx.fill()

  // Simple cat face mark
  const faceX = 1010
  const faceY = 300
  ctx.fillStyle = '#f6c58e'
  ctx.beginPath()
  ctx.moveTo(faceX - 120, faceY - 60)
  ctx.lineTo(faceX - 95, faceY - 170)
  ctx.lineTo(faceX - 30, faceY - 110)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(faceX + 120, faceY - 60)
  ctx.lineTo(faceX + 95, faceY - 170)
  ctx.lineTo(faceX + 30, faceY - 110)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(faceX, faceY, 150, 130, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#33261f'
  ctx.beginPath()
  ctx.ellipse(faceX - 50, faceY - 10, 12, 18, 0, 0, Math.PI * 2)
  ctx.ellipse(faceX + 50, faceY - 10, 12, 18, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#8a5a44'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(faceX - 30, faceY + 40)
  ctx.quadraticCurveTo(faceX - 15, faceY + 58, faceX, faceY + 38)
  ctx.quadraticCurveTo(faceX + 15, faceY + 58, faceX + 30, faceY + 40)
  ctx.stroke()
  ctx.fillStyle = '#ffb3b8'
  ctx.beginPath()
  ctx.ellipse(faceX - 75, faceY + 20, 18, 10, 0, 0, Math.PI * 2)
  ctx.ellipse(faceX + 75, faceY + 20, 18, 10, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#5eead4'
  ctx.font = '600 26px Segoe UI, system-ui, sans-serif'
  ctx.fillText('BLINKBUDDY  ·  20-20-20', 80, 110)

  ctx.fillStyle = '#f8fafc'
  ctx.font = '700 62px Segoe UI, system-ui, sans-serif'
  ctx.fillText(`I took ${breaks} eye ${breaks === 1 ? 'break' : 'breaks'}`, 80, 245)
  ctx.fillText('today.', 80, 320)

  ctx.fillStyle = '#94a3b8'
  ctx.font = '400 30px Segoe UI, system-ui, sans-serif'
  ctx.fillText(`${petName} and I are keeping our eyes happy.`, 80, 390)

  ctx.fillStyle = '#fbbf24'
  ctx.font = '700 34px Segoe UI, system-ui, sans-serif'
  ctx.fillText(`🔥 ${streak} day streak`, 80, 480)

  ctx.fillStyle = '#64748b'
  ctx.font = '400 22px Segoe UI, system-ui, sans-serif'
  ctx.fillText('Look 20 feet away for 20 seconds, every 20 minutes.', 80, 555)

  return canvas.toDataURL('image/png')
}

export function SettingsApp(): JSX.Element {
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [avatars, setAvatars] = useState<AvatarPack[]>([])
  const [avatar, setAvatar] = useState<AvatarPack | null>(null)
  const [state, setState] = useState<TimerSnapshot | null>(null)
  const [receivedAt, setReceivedAt] = useState(() => Date.now())
  const [clock, setClock] = useState(() => Date.now())
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null)
  const [group, setGroup] = useState<MessageGroup>('alert')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [visionStatus, setVisionStatus] = useState<VisionState | null>(null)
  const toastTimer = useRef<number | null>(null)

  const notify = useCallback((kind: 'ok' | 'error', message: string): void => {
    setToast({ kind, message })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 4200)
  }, [])

  useEffect(() => {
    let cancelled = false
    void window.api.getBootstrap().then((data) => {
      if (cancelled) return
      setBoot(data)
      setSettings(data.settings)
      setAvatars(data.avatars)
      setAvatar(data.avatar)
      setState(data.state)
      setReceivedAt(Date.now())
    })
    const offState = window.api.onState((next) => {
      setState(next)
      setReceivedAt(Date.now())
    })
    const offSettings = window.api.onSettings((next) => setSettings(next))
    const offAvatar = window.api.onAvatar((next) => setAvatar(next))
    const offVision = window.api.onVision((next) => setVisionStatus(next))
    return () => {
      cancelled = true
      offState()
      offSettings()
      offAvatar()
      offVision()
    }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [])

  const save = useCallback(async (patch: Partial<Settings>): Promise<void> => {
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev))
    const result = await window.api.updateSettings(patch)
    if (result.ok && result.settings) setSettings(result.settings)
    else if (!result.ok) notify('error', result.error ?? 'Could not save settings.')
  }, [notify])

  const refreshAvatars = useCallback(async (): Promise<void> => {
    const data = await window.api.getBootstrap()
    setAvatars(data.avatars)
    setAvatar(data.avatar)
    setSettings(data.settings)
  }, [])

  const handleAvatarResult = useCallback(
    async (result: Awaited<ReturnType<typeof window.api.addAvatar>>): Promise<void> => {
      if (result.canceled) return
      if (!result.ok) {
        notify('error', result.error ?? 'Could not add that avatar.')
        return
      }
      await refreshAvatars()
      notify('ok', `${result.pack?.name ?? 'Avatar'} is ready to use.`)
    },
    [notify, refreshAvatars]
  )

  const addImage = async (): Promise<void> => {
    setBusy('add')
    try {
      await handleAvatarResult(await window.api.addAvatar())
    } finally {
      setBusy(null)
    }
  }

  const importPack = async (): Promise<void> => {
    setBusy('pack')
    try {
      await handleAvatarResult(await window.api.importPack())
    } finally {
      setBusy(null)
    }
  }

  const handleDrop = async (event: ReactDragEvent): Promise<void> => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (!file) return
    setBusy('drop')
    try {
      await handleAvatarResult(await window.api.addAvatarPath(file))
    } finally {
      setBusy(null)
    }
  }

  const removeAvatar = async (pack: AvatarPack): Promise<void> => {
    if (pack.builtin) return
    if (!window.confirm(`Remove “${pack.name}” and its image files?`)) return
    const result = await window.api.removeAvatar(pack.id)
    if (!result.ok) {
      notify('error', result.error ?? 'Could not remove that avatar.')
      return
    }
    await refreshAvatars()
    notify('ok', `${pack.name} removed.`)
  }

  const saveMessages = (lines: string[]): void => {
    if (!settings || !avatar) return
    const existing = { ...(settings.messagesByAvatar[avatar.id] ?? {}) }
    if (lines.length) existing[group] = lines
    else delete existing[group]
    void save({ messagesByAvatar: { ...settings.messagesByAvatar, [avatar.id]: existing } })
  }

  const remainingMs = state ? Math.max(0, state.remainingMs - (clock - receivedAt)) : 0

  const share = (): void => {
    if (!state || !avatar) return
    const dataUrl = drawShareCard(state.breaksToday, state.streak, avatar.name)
    if (!dataUrl) return
    void window.api.saveShareCard(dataUrl).then((result) => {
      if (result.ok) notify('ok', 'Your share card was saved.')
      else if (!result.canceled) notify('error', result.error ?? 'Could not save the card.')
    })
  }

  const overrides = useMemo(() => {
    if (!settings || !avatar) return undefined
    return settings.messagesByAvatar[avatar.id]?.[group]
  }, [settings, avatar, group])

  if (!settings || !boot || !avatar) {
    return <div className="settings-loading">Waking up BlinkBuddy…</div>
  }

  const isPaused = state?.phase === 'PAUSED'

  return (
    <div className="settings-app">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">
            <BuiltinAvatar id="cat" state="idle" />
          </div>
          <div>
            <h1>BlinkBuddy</h1>
            <p>Little pet. Healthier eyes. 20-20-20, made friendly.</p>
          </div>
        </div>
        <div className="header-status">
          <div className={`status-pill status-${(state?.phase ?? 'WORKING').toLowerCase()}`}>
            <span className="status-dot" />
            <span>{state ? PHASE_LABELS[state.phase] : 'Starting'}</span>
            {state?.phase === 'WORKING' || state?.phase === 'BREAK_COUNTDOWN' || state?.phase === 'SNOOZED' ? (
              <strong>{formatClock(remainingMs)}</strong>
            ) : null}
          </div>
          <span className="version">v{boot.version}</span>
        </div>
      </header>

      <main className="settings-grid">
        <section className="card timer-card">
          <div className="card-heading">
            <h2>Eye rhythm</h2>
            <button
              type="button"
              className="ghost-button"
              onClick={() => void save({ workMinutes: 20, breakSeconds: 20, autoStartBreak: true })}
            >
              Reset to 20-20-20
            </button>
          </div>

          <div className="interval-row">
            <div className="interval-labels">
              <span>Work interval</span>
              <NumberField
                value={settings.workMinutes}
                min={1}
                max={180}
                suffix="min"
                onCommit={(workMinutes) => void save({ workMinutes })}
              />
            </div>
            <RangeField
              value={settings.workMinutes}
              min={1}
              max={180}
              onChange={(workMinutes) => void save({ workMinutes })}
            />
          </div>

          <div className="interval-row">
            <div className="interval-labels">
              <span>Look-away break</span>
              <NumberField
                value={settings.breakSeconds}
                min={5}
                max={300}
                suffix="sec"
                onCommit={(breakSeconds) => void save({ breakSeconds })}
              />
            </div>
            <RangeField
              value={settings.breakSeconds}
              min={5}
              max={300}
              onChange={(breakSeconds) => void save({ breakSeconds })}
            />
          </div>

          <Toggle
            label="Start the countdown automatically"
            hint="When a break is due, the 20 second countdown begins right away."
            checked={settings.autoStartBreak}
            onChange={(autoStartBreak) => void save({ autoStartBreak })}
          />

          <div className="button-row">
            <button type="button" className="solid-button" onClick={() => window.api.startBreak()}>
              👀 Start break now
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => (isPaused ? window.api.resume() : window.api.pause())}
            >
              {isPaused ? '▶ Resume timer' : '⏸ Pause timer'}
            </button>
            <button type="button" className="ghost-button" onClick={() => window.api.snooze()}>
              💤 Snooze 5 min
            </button>
          </div>
        </section>

        <section className="card sound-card">
          <div className="card-heading">
            <h2>Chimes</h2>
          </div>
          <Toggle
            label="Play a sound"
            hint="A gentle alert and a happy little finish."
            checked={settings.soundEnabled}
            onChange={(soundEnabled) => void save({ soundEnabled })}
          />
          <div className="volume-row">
            <span className={settings.soundEnabled ? '' : 'dim'}>Volume</span>
            <RangeField
              value={Math.round(settings.volume * 100)}
              min={0}
              max={100}
              onChange={(volume) => void save({ volume: volume / 100 })}
            />
            <span className="volume-value">{Math.round(settings.volume * 100)}%</span>
          </div>
          <button
            type="button"
            className="ghost-button"
            disabled={!settings.soundEnabled}
            onClick={() => playChime('complete', settings.volume)}
          >
            ♪ Test chime
          </button>
          <p className="fine-print">
            Chimes are generated on your device with the Web Audio API. No audio is downloaded or uploaded.
          </p>
        </section>

        <section
          className={`card avatar-card ${dragging ? 'drop-active' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => void handleDrop(event)}
        >
          <div className="card-heading">
            <h2>Your pet</h2>
            <div className="heading-actions">
              <button type="button" className="ghost-button" disabled={busy === 'add'} onClick={() => void addImage()}>
                + Add image
              </button>
              <button type="button" className="ghost-button" disabled={busy === 'pack'} onClick={() => void importPack()}>
                + Import pack
              </button>
              <button type="button" className="ghost-button" onClick={() => void window.api.openAvatarsFolder()}>
                Open folder
              </button>
            </div>
          </div>

          <div className="avatar-grid">
            {avatars.map((pack) => (
              <button
                key={pack.id}
                type="button"
                className={`avatar-tile ${pack.id === settings.avatarId ? 'selected' : ''}`}
                onClick={() => void save({ avatarId: pack.id })}
                title={pack.builtin ? 'Built-in avatar' : 'Custom avatar'}
              >
                <div className="avatar-tile-art">
                  <AvatarPreview pack={pack} />
                </div>
                <span className="avatar-tile-name">{pack.name}</span>
                {pack.builtin ? <span className="avatar-tile-badge">built-in</span> : null}
                {!pack.builtin ? (
                  <span
                    className="avatar-remove"
                    role="button"
                    tabIndex={0}
                    title="Remove this custom avatar"
                    onClick={(event) => {
                      event.stopPropagation()
                      void removeAvatar(pack)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.stopPropagation()
                        void removeAvatar(pack)
                      }
                    }}
                  >
                    ×
                  </span>
                ) : null}
              </button>
            ))}
            <button type="button" className="avatar-tile add-tile" onClick={() => void addImage()} disabled={busy === 'add'}>
              <div className="avatar-tile-art add-art">＋</div>
              <span className="avatar-tile-name">Add your own</span>
              <span className="avatar-tile-badge">PNG · GIF · WebP · SVG</span>
            </button>
          </div>

          <p className="fine-print">
            Drag an image anywhere on this card, or import a folder containing <code>avatar.json</code> with optional
            per-state images. Images are copied into BlinkBuddy’s own folder and loaded as pictures only — never executed.
            Max 5 MB per file.
          </p>
        </section>

        <section className="card messages-card">
          <div className="card-heading">
            <h2>Things {avatar.name} says</h2>
          </div>
          <div className="tab-row" role="tablist" aria-label="Message groups">
            {MESSAGE_GROUPS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={group === item}
                className={`tab ${group === item ? 'active' : ''}`}
                onClick={() => setGroup(item)}
              >
                {GROUP_LABELS[item]}
              </button>
            ))}
          </div>
          <MessageEditor
            key={`${avatar.id}-${group}`}
            group={group}
            pack={avatar}
            overrides={overrides}
            onSave={saveMessages}
          />
          <p className="fine-print">
            Edits apply to the next bubble immediately — no restart. Messages are saved per avatar.
          </p>
        </section>

        <section className="card appearance-card">
          <div className="card-heading">
            <h2>Home &amp; startup</h2>
          </div>
          <div className="field-label">Pet corner</div>
          <div className="corner-grid">
            {CORNERS.map((corner) => (
              <button
                key={corner.value}
                type="button"
                className={`corner-button ${settings.corner === corner.value && !settings.petPosition ? 'active' : ''}`}
                onClick={() => void save({ corner: corner.value, petPosition: null })}
              >
                <span aria-hidden="true">{corner.glyph}</span>
                {corner.label}
              </button>
            ))}
          </div>
          <div className="button-row">
            <button type="button" className="ghost-button" onClick={() => window.api.resetPetPosition()}>
              Snap pet to corner
            </button>
          </div>
          {settings.petPosition ? (
            <p className="fine-print">The pet is using a dragged position on this display.</p>
          ) : null}
          <Toggle
            label="Launch at startup"
            hint="Windows and macOS login item; Linux autostart entry."
            checked={settings.launchAtStartup}
            onChange={(launchAtStartup) => void save({ launchAtStartup })}
          />
          <p className="fine-print">
            The pet is a frameless always-on-top window that ignores mouse clicks everywhere except on the pet and its
            buttons.
          </p>
        </section>

        <section className="card vision-card">
          <div className="card-heading">
            <h2>Camera &amp; Presence (V2)</h2>
            <span className="avatar-tile-badge">on-device · off by default</span>
          </div>
          <div className="privacy-list" style={{ marginBottom: 12 }}>
            <li>
              <strong>All processing stays on this device.</strong> Frames are never saved, recorded, or uploaded.
            </li>
            <li>We only use a low-resolution frame every ~2 seconds for face presence and rough looking-away detection.</li>
            <li>Vision is off until you enable it and accept the privacy notice.</li>
            <li>Works best in good lighting. If it can’t access the camera, it will stay idle.</li>
          </div>
          <Toggle
            label="Enable camera presence detection"
            hint="Count work time only when you're at the screen; pause if you step away."
            checked={settings.vision.enabled && settings.vision.privacyAccepted}
            onChange={(enabled) => {
              if (enabled && !settings.vision.privacyAccepted) {
                void window.api.updateSettings({ vision: { ...settings.vision, privacyAccepted: true, enabled: true } })
              } else {
                void save({ vision: { ...settings.vision, enabled } })
              }
            }}
          />
          <Toggle
            label="Only count work time when a face is present"
            hint="Inspired by SafeEyes smart pause. If you leave for longer than the threshold, the timer pauses."
            checked={settings.vision.requireFaceForWork}
            onChange={(requireFaceForWork) => void save({ vision: { ...settings.vision, requireFaceForWork } })}
          />
          <Toggle
            label="Freeze break until I look away"
            hint="The break countdown waits while detection says you're still at the screen, and resumes once you look away."
            checked={settings.vision.verifyBreak}
            onChange={(verifyBreak) => void save({ vision: { ...settings.vision, verifyBreak } })}
          />
          <Toggle
            label="Nudge me if I stay on screen during a break"
            hint="While the countdown is frozen, the pet speaks up (message + short sound) until you actually look away."
            checked={settings.vision.nudgeDuringBreak}
            onChange={(nudgeDuringBreak) => void save({ vision: { ...settings.vision, nudgeDuringBreak } })}
          />
          <div className="interval-row">
            <div className="interval-labels">
              <span>Pause work after being away</span>
              <NumberField
                value={settings.vision.awayThresholdSeconds}
                min={5}
                max={300}
                suffix="sec"
                onCommit={(awayThresholdSeconds) => void save({ vision: { ...settings.vision, awayThresholdSeconds } })}
              />
            </div>
            <RangeField
              value={settings.vision.awayThresholdSeconds}
              min={5}
              max={60}
              onChange={(awayThresholdSeconds) => void save({ vision: { ...settings.vision, awayThresholdSeconds } })}
            />
          </div>
          <div className="interval-row">
            <div className="interval-labels">
              <span>Max hold while you stay on screen</span>
              <NumberField
                value={settings.vision.breakExtendSeconds}
                min={5}
                max={120}
                suffix="sec"
                onCommit={(breakExtendSeconds) => void save({ vision: { ...settings.vision, breakExtendSeconds } })}
              />
            </div>
            <RangeField
              value={settings.vision.breakExtendSeconds}
              min={5}
              max={60}
              onChange={(breakExtendSeconds) => void save({ vision: { ...settings.vision, breakExtendSeconds } })}
            />
          </div>
          <p className="vision-status">
            Camera status:{' '}
            {visionStatus && visionStatus.error ? (
              <span className="vision-status-text vision-error">{visionStatus.error}</span>
            ) : settings.vision.enabled && settings.vision.privacyAccepted ? (
              visionStatus && visionStatus.available ? (
                <span className="vision-status-text vision-ok">
                  {visionStatus.facePresent && !visionStatus.lookingAway
                    ? 'watching · you are at the screen'
                    : 'watching · you are away'}
                </span>
              ) : (
                <span className="vision-status-text">
                  {visionStatus?.hasPermission === false ? 'camera permission needed' : 'starting…'}
                </span>
              )
            ) : (
              <span className="vision-status-text">off</span>
            )}
          </p>
          <div className="button-row">
            <button type="button" className="ghost-button" onClick={() => void window.api.requestVisionPermission()}>
              Request camera permission / Accept privacy
            </button>
          </div>
          <p className="fine-print">
            On first enable, your OS may ask for camera permission. All detection runs locally using face-api.js in a
            hidden window. No images leave your computer.
          </p>
        </section>

        <section className="card stats-card">
          <div className="card-heading">
            <h2>Today’s wins</h2>
            <button type="button" className="ghost-button" onClick={share}>
              ⇪ Save share card
            </button>
          </div>
          <div className="stats-row">
            <div className="stat">
              <strong>{state?.breaksToday ?? 0}</strong>
              <span>breaks today</span>
            </div>
            <div className="stat">
              <strong>🔥 {state?.streak ?? 0}</strong>
              <span>day streak</span>
            </div>
            <div className="stat">
              <strong>{state?.totalBreaks ?? 0}</strong>
              <span>all-time breaks</span>
            </div>
          </div>
          <p className="fine-print">
            A break counts when the full countdown finishes. Streaks count days with at least one completed break.
          </p>
        </section>

        <section className="card privacy-card">
          <div className="card-heading">
            <h2>Privacy promise</h2>
          </div>
          <ul className="privacy-list">
            <li>
              <strong>No camera in v1.</strong> This build has no webcam code at all, so nothing can be recorded.
            </li>
            <li>Settings and stats live in a plain JSON file inside your OS app-data folder.</li>
            <li>No accounts, no analytics, no network calls. Your pet never phones home.</li>
            <li>
              When v2 adds on-device presence detection, it will be off by default and will never save, record, or
              upload a frame.
            </li>
          </ul>
          <div className="button-row">
            <button type="button" className="ghost-button" onClick={() => window.api.closeSettings()}>
              Close settings
            </button>
            <button type="button" className="danger-button" onClick={() => window.api.quit()}>
              Quit BlinkBuddy
            </button>
          </div>
        </section>
      </main>

      <footer className="app-footer">
        <span>
          Built with care. 20 minutes of focus, 20 seconds for your eyes. <span className="footer-sep">·</span> Windows,
          macOS &amp; Linux.
        </span>
        <button type="button" className="link-button" onClick={() => void window.api.openAvatarsFolder()}>
          Avatar folder
        </button>
      </footer>

      {toast ? <div className={`toast toast-${toast.kind}`}>{toast.message}</div> : null}
      {dragging ? <div className="drop-overlay">Drop an image or avatar pack →</div> : null}
    </div>
  )
}
