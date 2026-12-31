import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, DragEvent as ReactDragEvent } from 'react'
import type {
  AvatarPack,
  AvatarState,
  Bootstrap,
  Corner,
  MessageGroup,
  Phase,
  Settings,
  TimerSnapshot,
  VisionSettings,
  VisionState
} from '@shared/types'
import { AVATAR_STATES, MESSAGE_GROUPS } from '@shared/types'
import { BuiltinAvatar } from '@renderer/shared/BuiltinAvatar'
import { DitherWave } from '@renderer/shared/DitherWave'
import { playChime } from '@renderer/shared/audio'
import {
  IconCamera,
  IconChart,
  IconClose,
  IconDownload,
  IconEye,
  IconFolder,
  IconPause,
  IconPlay,
  IconPlus,
  IconSnooze,
  IconSpark,
  IconVolume
} from '@renderer/shared/Icons'
import { CameraTab } from './CameraTab'
import { Onboarding } from './Onboarding'
import { drawShareCard } from './shareCard'

type NavTab = 'timer' | 'pet' | 'camera' | 'stats'

const GROUP_LABELS: Record<MessageGroup, string> = {
  alert: 'Break due',
  counting: 'Countdown',
  happy: 'Finished',
  snooze: 'Snoozed',
  idle: 'Idle',
  redirect: 'Look-away',
  blink: 'Low blink'
}

const GROUP_WHEN: Record<MessageGroup, string> = {
  alert: 'Shown when your work session ends.',
  counting: 'Shown during the eye-rest countdown.',
  happy: 'Shown right after you finish a break.',
  snooze: 'Shown when you snooze a break for 5 minutes.',
  idle: 'Occasional gentle check-in while working.',
  redirect: 'Shown if the camera sees you still looking at the screen during a break.',
  blink: 'Shown during work if your blink rate drops.'
}

const STATE_LABELS: Record<AvatarState, string> = {
  idle: 'Idle',
  alert: 'Break due',
  counting: 'Looking away',
  happy: 'Happy',
  sleeping: 'Sleeping'
}

const PHASE_LABELS: Record<Phase, string> = {
  WORKING: 'Working',
  ALERT: 'Break due',
  BREAK_COUNTDOWN: 'Eye break',
  HAPPY: 'Complete',
  PAUSED: 'Paused',
  SNOOZED: 'Snoozed'
}

const PRESETS = [
  { label: '20-20-20 Classic', workMinutes: 20, breakSeconds: 20 },
  { label: 'Deep Focus (40m / 30s)', workMinutes: 40, breakSeconds: 30 },
  { label: 'Gentle (15m / 20s)', workMinutes: 15, breakSeconds: 20 }
]

const CORNERS: { value: Corner; label: string }[] = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' }
]

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${`${seconds}`.padStart(2, '0')}`
}

function AvatarPreview({
  pack,
  state = 'idle',
  nudgeKind = null
}: {
  pack: AvatarPack
  state?: AvatarState
  nudgeKind?: 'blink' | 'redirect' | null
}): JSX.Element {
  if (pack.builtin) return <BuiltinAvatar id={pack.id} state={state} nudgeKind={nudgeKind} />
  const src = pack.states[state] ?? pack.fallback
  if (!src) return <div className="avatar-placeholder">?</div>
  return <img src={src} alt={pack.name} draggable={false} />
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange
}: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}): JSX.Element {
  return (
    <label className={`toggle-row ${disabled ? 'is-disabled' : ''}`}>
      <span className="toggle-copy">
        <span className="toggle-label">{label}</span>
        {hint ? <span className="toggle-hint">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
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
  disabled,
  onCommit
}: {
  value: number
  min: number
  max: number
  suffix: string
  disabled?: boolean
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
        disabled={disabled}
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
  disabled,
  onChange
}: {
  value: number
  min: number
  max: number
  step?: number
  disabled?: boolean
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
      disabled={disabled}
      value={draft}
      onChange={(event) => setDraft(Number(event.target.value))}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
      style={{ '--fill': `${((draft - min) / Math.max(1, max - min)) * 100}%` } as CSSProperties}
    />
  )
}

function SliderRow({
  label,
  value,
  min,
  max,
  suffix,
  disabled,
  onCommit
}: {
  label: string
  value: number
  min: number
  max: number
  suffix: string
  disabled?: boolean
  onCommit: (value: number) => void
}): JSX.Element {
  return (
    <div className={`slider-row ${disabled ? 'is-disabled' : ''}`}>
      <div className="slider-head">
        <span>{label}</span>
        <NumberField value={value} min={min} max={max} suffix={suffix} disabled={disabled} onCommit={onCommit} />
      </div>
      <RangeField value={value} min={min} max={max} disabled={disabled} onChange={onCommit} />
    </div>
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
  const initial = (overrides && overrides.length ? overrides : pack.messages[group] ?? []).join('\n')
  const [draft, setDraft] = useState(initial)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const areaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    setDraft(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack.id, group])

  const commitText = (text: string): void => {
    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 50)
    onSave(lines)
    setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
  }

  const insertToken = (token: string): void => {
    const el = areaRef.current
    if (!el) {
      const next = `${draft}${draft && !draft.endsWith(' ') ? ' ' : ''}${token}`
      setDraft(next)
      commitText(next)
      return
    }
    const start = el.selectionStart ?? draft.length
    const end = el.selectionEnd ?? draft.length
    const next = draft.slice(0, start) + token + draft.slice(end)
    setDraft(next)
    commitText(next)
    window.requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  return (
    <div className="message-editor">
      <div className="message-meta">
        <span>{GROUP_WHEN[group]} One line per message.</span>
        {savedAt ? <span className="saved-note">Saved {savedAt}</span> : null}
      </div>
      <textarea
        ref={areaRef}
        value={draft}
        spellCheck={false}
        rows={4}
        placeholder={`Messages for ${GROUP_LABELS[group]}`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => commitText(draft)}
      />
      <div className="message-footer">
        <div className="token-bar">
          <span>Insert:</span>
          {['{name}', '{streak}', '{seconds}'].map((token) => (
            <button key={token} type="button" className="token-chip" onClick={() => insertToken(token)}>
              {token}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-link"
          onClick={() => {
            setDraft((pack.messages[group] ?? []).join('\n'))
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

export function SettingsApp(): JSX.Element {
  const [tab, setTab] = useState<NavTab>('timer')
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [avatars, setAvatars] = useState<AvatarPack[]>([])
  const [avatar, setAvatar] = useState<AvatarPack | null>(null)
  const [state, setState] = useState<TimerSnapshot | null>(null)
  const [receivedAt, setReceivedAt] = useState(() => Date.now())
  const [clock, setClock] = useState(() => Date.now())
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null)
  const [group, setGroup] = useState<MessageGroup>('alert')
  const [previewState, setPreviewState] = useState<AvatarState>('idle')
  const [previewIndex, setPreviewIndex] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [visionStatus, setVisionStatus] = useState<VisionState | null>(null)
  const toastTimer = useRef<number | null>(null)

  const notify = useCallback((kind: 'ok' | 'error', message: string): void => {
    setToast({ kind, message })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3800)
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

  const save = useCallback(
    async (patch: Partial<Settings>): Promise<void> => {
      setSettings((prev) => (prev ? { ...prev, ...patch } : prev))
      const result = await window.api.updateSettings(patch)
      if (result.ok && result.settings) setSettings(result.settings)
      else if (!result.ok) notify('error', result.error ?? 'Could not save settings.')
    },
    [notify]
  )

  const saveVision = useCallback(
    (patch: Partial<VisionSettings>): void => {
      if (!settings) return
      void save({ vision: { ...settings.vision, ...patch } })
    },
    [settings, save]
  )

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
      notify('ok', `${result.pack?.name ?? 'Avatar'} selected.`)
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
    const dataUrl = drawShareCard(state.breaksToday, state.streak, avatar)
    if (!dataUrl) return
    void window.api.saveShareCard(dataUrl).then((result) => {
      if (result.ok) notify('ok', 'Share card saved.')
      else if (!result.canceled) notify('error', result.error ?? 'Could not save the card.')
    })
  }

  const overrides = useMemo(() => {
    if (!settings || !avatar) return undefined
    return settings.messagesByAvatar[avatar.id]?.[group]
  }, [settings, avatar, group])

  const previewLines = useMemo(() => {
    if (!avatar) return ['Ready when you are.']
    const pool = overrides?.length ? overrides : avatar.messages[group] ?? []
    return pool.length ? pool : ['Ready when you are.']
  }, [avatar, overrides, group])

  const previewLine = useMemo(() => {
    const raw = previewLines[previewIndex % previewLines.length] ?? previewLines[0]
    return raw
      .replace(/\{name\}/g, avatar?.name ?? 'Buddy')
      .replace(/\{streak\}/g, String(state?.streak ?? 1))
      .replace(/\{seconds\}/g, String(settings?.breakSeconds ?? 20))
  }, [previewLines, previewIndex, avatar?.name, state?.streak, settings?.breakSeconds])

  if (!settings || !boot || !avatar) {
    return <div className="settings-loading">Loading Lookout20...</div>
  }

  if (!settings.onboardingCompleted) {
    return (
      <Onboarding
        settings={settings}
        avatars={avatars}
        onSave={save}
        onRequestCamera={async () => {
          await window.api.requestVisionPermission()
        }}
        onComplete={async () => {
          await save({ onboardingCompleted: true })
        }}
      />
    )
  }

  const isPaused = state?.phase === 'PAUSED'
  const phase = state?.phase ?? 'WORKING'

  return (
    <div
      className="app-shell"
      onDragOver={(event) => {
        if (tab === 'pet') {
          event.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        if (tab === 'pet') void handleDrop(event)
      }}
    >
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <AvatarPreview pack={avatar} state="idle" />
          </div>
          <div>
            <h1>Lookout20</h1>
            <span>20-20-20 companion</span>
          </div>
        </div>

        <div className="session-box">
          <div className="session-top">
            <span className={`status-dot phase-${phase.toLowerCase()}`} />
            <span className="session-phase">{PHASE_LABELS[phase]}</span>
            {phase === 'WORKING' || phase === 'BREAK_COUNTDOWN' || phase === 'SNOOZED' ? (
              <strong className="session-clock">{formatClock(remainingMs)}</strong>
            ) : null}
          </div>
          <div className="session-actions">
            <button type="button" className="btn-primary compact" onClick={() => window.api.startBreak()}>
              <IconEye size={13} />
              <span>Break now</span>
            </button>
            <button
              type="button"
              className="btn-icon"
              title={isPaused ? 'Resume timer' : 'Pause timer'}
              onClick={() => (isPaused ? window.api.resume() : window.api.pause())}
            >
              {isPaused ? <IconPlay size={13} /> : <IconPause size={13} />}
            </button>
            <button
              type="button"
              className="btn-icon"
              title="Snooze 5 minutes"
              disabled={phase === 'WORKING' || phase === 'PAUSED' || phase === 'HAPPY'}
              onClick={() => window.api.snooze()}
            >
              <IconSnooze size={13} />
            </button>
          </div>
        </div>

        <nav className="nav-list" aria-label="Preferences">
          <button type="button" className={`nav-item ${tab === 'timer' ? 'active' : ''}`} onClick={() => setTab('timer')}>
            <IconEye size={15} />
            <span>Timer &amp; Sound</span>
          </button>
          <button type="button" className={`nav-item ${tab === 'pet' ? 'active' : ''}`} onClick={() => setTab('pet')}>
            <IconSpark size={15} />
            <span>Pet &amp; Messages</span>
          </button>
          <button type="button" className={`nav-item ${tab === 'camera' ? 'active' : ''}`} onClick={() => setTab('camera')}>
            <IconCamera size={15} />
            <span>Camera</span>
            {settings.vision.enabled && settings.vision.privacyAccepted ? <span className="nav-dot" /> : null}
          </button>
          <button type="button" className={`nav-item ${tab === 'stats' ? 'active' : ''}`} onClick={() => setTab('stats')}>
            <IconChart size={15} />
            <span>Stats</span>
          </button>
        </nav>

        <div className="sidebar-motif" aria-hidden="true">
          <DitherWave width={236} height={74} step={5} variant="ribbon" />
        </div>

        <div className="sidebar-foot">
          <span className="version">v{boot.version}</span>
          <button type="button" className="btn-link danger" onClick={() => window.api.quit()}>
            Quit app
          </button>
        </div>
      </aside>

      <main className="main-pane">
        {tab === 'timer' ? (
          <div className="tab-panel">
            <div className="panel-head">
              <div>
                <h2>Timer &amp; Sound</h2>
                <p>Choose a preset or fine-tune how often you rest your eyes.</p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void save({ onboardingCompleted: false })}
              >
                Setup guide
              </button>
            </div>

            <div className="preset-row">
              {PRESETS.map((p) => {
                const active = settings.workMinutes === p.workMinutes && settings.breakSeconds === p.breakSeconds
                return (
                  <button
                    key={p.label}
                    type="button"
                    className={`preset-chip ${active ? 'active' : ''}`}
                    onClick={() => void save({ workMinutes: p.workMinutes, breakSeconds: p.breakSeconds })}
                  >
                    {p.label}
                  </button>
                )
              })}
            </div>

            <div className="section-block">
              <SliderRow
                label="Work interval"
                value={settings.workMinutes}
                min={1}
                max={120}
                suffix="min"
                onCommit={(workMinutes) => void save({ workMinutes })}
              />
              <SliderRow
                label="Break duration"
                value={settings.breakSeconds}
                min={5}
                max={120}
                suffix="sec"
                onCommit={(breakSeconds) => void save({ breakSeconds })}
              />
              <ToggleRow
                label="Auto-start break countdown"
                hint="Begin the countdown as soon as the work timer finishes."
                checked={settings.autoStartBreak}
                onChange={(autoStartBreak) => void save({ autoStartBreak })}
              />
            </div>

            <div className="section-block">
              <ToggleRow
                label="Chime sounds"
                hint="Synthesized locally with Web Audio. No audio files leave your device."
                checked={settings.soundEnabled}
                onChange={(soundEnabled) => void save({ soundEnabled })}
              />
              <div className={`volume-row ${settings.soundEnabled ? '' : 'is-disabled'}`}>
                <IconVolume size={15} muted={!settings.soundEnabled} />
                <RangeField
                  value={Math.round(settings.volume * 100)}
                  min={0}
                  max={100}
                  disabled={!settings.soundEnabled}
                  onChange={(volume) => void save({ volume: volume / 100 })}
                />
                <span className="volume-val">{Math.round(settings.volume * 100)}%</span>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!settings.soundEnabled}
                  onClick={() => playChime('complete', settings.volume)}
                >
                  Test
                </button>
              </div>
            </div>

            <div className="section-block">
              <ToggleRow
                label="Launch at startup"
                hint="Start quietly in your system tray when you log in."
                checked={settings.launchAtStartup}
                onChange={(launchAtStartup) => void save({ launchAtStartup })}
              />
            </div>
          </div>
        ) : null}

        {tab === 'pet' ? (
          <div className="tab-panel">
            <div className="panel-head">
              <div>
                <h2>Pet &amp; Messages</h2>
                <p>Preview your companion’s expressions, customize its lines, or drop a custom image.</p>
              </div>
              <div className="head-actions">
                <button type="button" className="btn-secondary" disabled={busy === 'add'} onClick={() => void addImage()}>
                  <IconPlus size={13} />
                  <span>Image</span>
                </button>
                <button type="button" className="btn-secondary" disabled={busy === 'pack'} onClick={() => void importPack()}>
                  <IconFolder size={13} />
                  <span>Pack</span>
                </button>
              </div>
            </div>

            <div className="pet-stage-preview">
              <div className="preview-stage-art">
                <AvatarPreview
                  pack={avatar}
                  state={previewState}
                  nudgeKind={group === 'blink' ? 'blink' : group === 'redirect' ? 'redirect' : null}
                />
              </div>
              <div className="preview-stage-meta">
                <div
                  className="preview-bubble"
                  role="button"
                  tabIndex={0}
                  title="Click to cycle message"
                  onClick={() => setPreviewIndex((n) => n + 1)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setPreviewIndex((n) => n + 1)
                  }}
                >
                  {previewLine}
                </div>
                <div className="pill-tabs compact">
                  {AVATAR_STATES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`pill-tab ${previewState === st ? 'active' : ''}`}
                      onClick={() => setPreviewState(st)}
                    >
                      {STATE_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="section-block">
              <div className="avatar-grid">
                {avatars.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    className={`avatar-tile ${pack.id === settings.avatarId ? 'selected' : ''}`}
                    onClick={() => void save({ avatarId: pack.id })}
                  >
                    <div className="avatar-tile-art">
                      <AvatarPreview pack={pack} state="idle" />
                    </div>
                    <span className="avatar-tile-name">{pack.name}</span>
                    {!pack.builtin ? (
                      <span
                        className="avatar-remove"
                        role="button"
                        tabIndex={0}
                        title="Remove custom avatar"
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
                        <IconClose size={11} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>

            <div className="section-block">
              <div className="subhead">
                <span>Screen corner</span>
                {settings.petPosition ? (
                  <button type="button" className="btn-link" onClick={() => window.api.resetPetPosition()}>
                    Snap back to corner
                  </button>
                ) : null}
              </div>
              <div className="mini-screen compact">
                {CORNERS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`mini-corner pos-${c.value} ${settings.corner === c.value && !settings.petPosition ? 'active' : ''}`}
                    onClick={() => void save({ corner: c.value, petPosition: null })}
                  >
                    <span className="mini-dot" />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="section-block">
              <div className="subhead">
                <span>{avatar.name}’s messages</span>
              </div>
              <div className="pill-tabs" role="tablist">
                {MESSAGE_GROUPS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={group === item}
                    className={`pill-tab ${group === item ? 'active' : ''}`}
                    onClick={() => {
                      setGroup(item)
                      setPreviewIndex(0)
                      if (item === 'alert') setPreviewState('alert')
                      else if (item === 'counting' || item === 'redirect') setPreviewState('counting')
                      else if (item === 'happy') setPreviewState('happy')
                      else if (item === 'snooze') setPreviewState('sleeping')
                      else setPreviewState('idle')
                    }}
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
            </div>
          </div>
        ) : null}

        {tab === 'camera' ? (
          <CameraTab
            vision={settings.vision}
            status={visionStatus}
            onSave={saveVision}
            onRequestPermission={() => void window.api.requestVisionPermission()}
            ToggleRow={ToggleRow}
            SliderRow={SliderRow}
          />
        ) : null}

        {tab === 'stats' ? (
          <div className="tab-panel">
            <div className="panel-head">
              <div>
                <h2>Stats</h2>
                <p>Stored locally in a plain JSON file. No accounts or telemetry.</p>
              </div>
              <button type="button" className="btn-secondary" onClick={share}>
                <IconDownload size={13} />
                <span>Save share card</span>
              </button>
            </div>

            <div className="stats-band">
              <div className="stat-item">
                <strong>{state?.breaksToday ?? 0}</strong>
                <span>Breaks today</span>
              </div>
              <div className="stat-item">
                <strong>{state?.streak ?? 0}</strong>
                <span>Day streak</span>
              </div>
              <div className="stat-item">
                <strong>{state?.totalBreaks ?? 0}</strong>
                <span>All-time breaks</span>
              </div>
            </div>

            {settings.vision.enabled && settings.vision.privacyAccepted ? (
              <div className="stats-grid secondary">
                <div className="stat-box">
                  <strong>{visionStatus?.available ? `${visionStatus.blinksPerMin}/min` : '--'}</strong>
                  <span>Current blink rate</span>
                </div>
                <div className="stat-box">
                  <strong>{visionStatus?.totalBlinks ?? 0}</strong>
                  <span>Blinks this session</span>
                </div>
              </div>
            ) : null}

            <div className="section-block">
              <div className="subhead">
                <span>Privacy &amp; storage</span>
                <button type="button" className="btn-link" onClick={() => void window.api.openAvatarsFolder()}>
                  Open avatars folder
                </button>
              </div>
              <p className="quiet-copy">
                Settings and stats live only on your machine. Camera processing runs on-device in memory with bundled
                MediaPipe models and never writes frames or makes network requests.
              </p>
            </div>
          </div>
        ) : null}
      </main>

      {toast ? <div className={`toast toast-${toast.kind}`}>{toast.message}</div> : null}
      {dragging ? <div className="drop-overlay">Drop an image or avatar pack</div> : null}
    </div>
  )
}
