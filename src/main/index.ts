import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  powerMonitor,
  protocol,
  screen,
  session,
  shell,
  systemPreferences
} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { SettingsStore } from './store'
import { AvatarManager } from './avatars'
import { TimerEngine, configFromSettings } from './timer'
import { IPC } from '../shared/ipc'
import { HAPPY_MS, SNOOZE_MS } from '../shared/defaults'
import type {
  AvatarPack,
  Bootstrap,
  ChimeKind,
  Corner,
  MessageGroup,
  PetNudgeEvent,
  Phase,
  Settings,
  TimerSnapshot,
  VisionState
} from '../shared/types'
import { MESSAGE_GROUPS } from '../shared/types'

const PET_WIDTH = 340
const PET_HEIGHT = 340
const EDGE_MARGIN = 16

// Smoke runs get an isolated, disposable user-data dir before the
// single-instance lock is taken so tests never collide with the real app.
const SMOKE = Boolean(process.env['BLINKBUDDY_SMOKE'])
if (SMOKE) {
  app.setPath('userData', path.join(app.getPath('temp'), 'blinkbuddy-smoke-profile'))
}

const SINGLE_INSTANCE = app.requestSingleInstanceLock()

/** Smoke-only mode: synthetic vision reports drive the timer (no camera). */
const SYNTHETIC_VISION = process.env['BLINKBUDDY_SMOKE'] === 'pause' || process.env['BLINKBUDDY_SMOKE'] === 'nudge'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'blinkbuddy-avatar',
    privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: false }
  },
  {
    scheme: 'blinkbuddy-model',
    privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: false }
  }
])

let store: SettingsStore
let avatars: AvatarManager
let engine: TimerEngine
let petWindow: BrowserWindow | null = null
let settingsWindow: BrowserWindow | null = null
let tray: Tray | null = null
let ticker: NodeJS.Timeout | null = null
let cachedAvatars: AvatarPack[] = []
let lastTrayPhase: Phase | null = null
let lastChimePhase: Phase | null = null
let smokeTimer: NodeJS.Timeout | null = null

let visionWindow: BrowserWindow | null = null
let lastVisionStateSent = ''
let lastSmokeVisionLogAt = 0
let lastVisionStateObj: string | null = null
let visionState: VisionState = {
  available: true,
  enabled: false,
  hasPermission: null,
  facePresent: false,
  lookingAway: false,
  yawDeg: 0,
  pitchDeg: 0,
  gazeAway: false,
  blinksPerMin: 0,
  totalBlinks: 0,
  lastBlinkAt: null,
  awayMs: 0,
  lastSeenAt: null,
  error: null
}
let awaySince: number | null = null
let pausedByVision = false
/** At least one vision report has arrived since this break started. */
let breakHasReports = false
/** When that first report arrived - the break-verification grace clock. */
let breakFirstReportAt = 0
let breakLookAwaySeen = false
/** True while the break countdown is frozen (user stays at the screen). */
let breakHolding = false
/** Total wall time this break has spent frozen - budgeted by breakExtendSeconds. */
let breakHeldMs = 0
/** When the hold was last re-asserted, to accumulate breakHeldMs. */
let breakLastHoldTick = 0
/** When the last "you are still here" nudge went out this break (0 = none). */
let breakNudgedAt = 0
/** Phase seen during the previous vision pass - lets us reset on any transition. */
let lastKnownPhase: Phase | null = null
let lastVisionReportAt = 0

/** How old a vision report may be before we treat detection as unavailable. */
const VISION_STALE_MS = 15000
/** Observe for this long into a break before deciding "never looked away". */
const VISION_VERIFY_GRACE_MS = 5000
/** Repeat the on-screen nudge at most every 10 seconds during a break. */
const BREAK_NUDGE_INTERVAL_MS = 10000
/** Hold the ALERT phase while user stays on screen before starting break. */
let alertHold = false
let alertNudgedAt = 0
let workPresentSince: number | null = null
let lastBlinkNudgeAt = 0
const BLINK_WARMUP_MS = 45_000
const BLINK_COOLDOWN_MS = 240_000

function isDev(): boolean {
  return !app.isPackaged
}

function rendererUrl(page: string): string | null {
  const base = process.env['ELECTRON_RENDERER_URL']
  return base ? `${base}/${page}/index.html` : null
}

function loadPage(win: BrowserWindow, page: 'pet' | 'settings' | 'vision'): void {
  const url = rendererUrl(page)
  if (isDev() && url) void win.loadURL(url)
  else void win.loadFile(path.join(__dirname, `../renderer/${page}/index.html`))
}

function preloadPath(): string {
  return path.join(__dirname, '../preload/index.js')
}

function visionPreloadPath(): string {
  return path.join(__dirname, '../preload/vision.js')
}

/** MediaPipe WASM & FaceLandmarker assets fetched via `npm run fetch:models`. */
function modelsBasePath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'models', 'mediapipe')
    : path.join(app.getAppPath(), 'resources', 'models', 'mediapipe')
}

/* ------------------------------------------------------------------ */
/* Avatars                                                             */
/* ------------------------------------------------------------------ */

function effectiveAvatar(pack: AvatarPack, settings: Settings): AvatarPack {
  const overrides = settings.messagesByAvatar[pack.id]
  if (!overrides) return pack
  const messages: Record<MessageGroup, string[]> = { ...pack.messages }
  for (const group of MESSAGE_GROUPS) {
    const lines = overrides[group]
    if (lines && lines.length > 0) messages[group] = lines
  }
  return { ...pack, messages }
}

function currentAvatar(): AvatarPack {
  const settings = store.settings
  const found = cachedAvatars.find((pack) => pack.id === settings.avatarId)
  if (found) return effectiveAvatar(found, settings)
  const fallback = cachedAvatars.find((pack) => pack.builtin) ?? cachedAvatars[0]
  return effectiveAvatar(fallback, settings)
}

async function refreshAvatars(): Promise<AvatarPack[]> {
  cachedAvatars = await avatars.list()
  const settings = store.settings
  if (!cachedAvatars.some((pack) => pack.id === settings.avatarId)) {
    store.update({ avatarId: cachedAvatars[0]?.id ?? 'cat' })
  }
  return cachedAvatars
}

/* ------------------------------------------------------------------ */
/* Windows                                                             */
/* ------------------------------------------------------------------ */

function cornerPosition(corner: Corner, display: Electron.Display, width: number, height: number): { x: number; y: number } {
  const { x, y, width: w, height: h } = display.workArea
  const left = x + EDGE_MARGIN
  const right = x + w - width - EDGE_MARGIN
  const top = y + EDGE_MARGIN
  const bottom = y + h - height - EDGE_MARGIN
  return {
    x: corner === 'top-left' || corner === 'bottom-left' ? left : right,
    y: corner === 'top-left' || corner === 'top-right' ? top : bottom
  }
}

function clampToVisible(x: number, y: number): { x: number; y: number } {
  const display = screen.getDisplayNearestPoint({ x, y })
  const area = display.workArea
  const maxX = area.x + Math.max(0, area.width - PET_WIDTH)
  const maxY = area.y + Math.max(0, area.height - PET_HEIGHT)
  return {
    x: Math.round(Math.min(maxX, Math.max(area.x, x))),
    y: Math.round(Math.min(maxY, Math.max(area.y, y)))
  }
}

function positionPet(useSaved: boolean): void {
  if (!petWindow || petWindow.isDestroyed()) return
  const saved = store.settings.petPosition
  if (useSaved && saved) {
    const point = clampToVisible(saved.x, saved.y)
    petWindow.setPosition(point.x, point.y, false)
    return
  }
  const display = petWindow
    ? screen.getDisplayMatching(petWindow.getBounds())
    : screen.getPrimaryDisplay()
  const point = cornerPosition(store.settings.corner, display, PET_WIDTH, PET_HEIGHT)
  petWindow.setPosition(point.x, point.y, false)
}

function createPetWindow(): void {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive()
    return
  }

  petWindow = new BrowserWindow({
    width: PET_WIDTH,
    height: PET_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  })

  petWindow.setAlwaysOnTop(true, 'screen-saver')
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  petWindow.setIgnoreMouseEvents(true, { forward: true })
  attachSmokeLogging(petWindow, 'pet')
  positionPet(true)
  loadPage(petWindow, 'pet')

  petWindow.once('ready-to-show', () => {
    if (!petWindow || petWindow.isDestroyed()) return
    petWindow.showInactive()
    sendState()
  })

  petWindow.on('closed', () => {
    petWindow = null
  })
}

function createSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show()
    settingsWindow.focus()
    return
  }

  settingsWindow = new BrowserWindow({
    width: 860,
    height: 600,
    minWidth: 720,
    minHeight: 500,
    show: false,
    title: 'BlinkBuddy',
    backgroundColor: '#f6f6f3',
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  settingsWindow.once('ready-to-show', () => {
    settingsWindow?.show()
    settingsWindow?.focus()
  })
  settingsWindow.on('closed', () => {
    settingsWindow = null
  })
  attachSmokeLogging(settingsWindow, 'settings')
  loadPage(settingsWindow, 'settings')
}

/* ------------------------------------------------------------------ */
/* Messaging                                                           */
/* ------------------------------------------------------------------ */

let lastSnapshotSent = ''
let lastTooltip = ''

function snapshot(): TimerSnapshot {
  return engine.snapshot(Date.now())
}

function sendState(): void {
  const s = snapshot()
  const key = JSON.stringify(s)
  if (key === lastSnapshotSent) return
  lastSnapshotSent = key
  broadcast(petWindow, 'pet', IPC.stateChanged, s)
  broadcast(settingsWindow, 'settings', IPC.stateChanged, s)
}

function broadcastSettings(): void {
  broadcast(petWindow, 'pet', IPC.settingsChanged, store.settings)
  broadcast(settingsWindow, 'settings', IPC.settingsChanged, store.settings)
  sendAvatar()
}

function sendAvatar(): void {
  const avatar = currentAvatar()
  broadcast(petWindow, 'pet', IPC.avatarChanged, avatar)
  broadcast(settingsWindow, 'settings', IPC.avatarChanged, avatar)
}

function sendChime(kind: ChimeKind): void {
  if (!store.settings.soundEnabled) return
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send(IPC.chime, kind)
  }
}

const sendFailureLogged = new Set<string>()

/** Send to one window with labeled smoke diagnostics - never lets a dead
 * frame turn into an endless uncaught 'webFrameMain' error stream. */
function broadcast(win: BrowserWindow | null, name: string, channel: string, payload: unknown): void {
  try {
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) {
      if (!sendFailureLogged.has(name)) {
        sendFailureLogged.add(name)
        console.warn(`[smoke:${name}] pass skipped: destroyed window/frame`)
      }
      return
    }
    win.webContents.send(channel, payload)
  } catch (error) {
    const key = `${name}:error`
    if (!sendFailureLogged.has(key)) {
      sendFailureLogged.add(key)
      console.warn(`[smoke:${name}] send error on ${channel}`, error)
    }
  }
}

function sendVisionState(): void {
  const payload = JSON.stringify(visionState)
  if (payload === lastVisionStateSent) return
  lastVisionStateSent = payload
  broadcast(petWindow, 'pet', IPC.visionState, visionState)
  broadcast(settingsWindow, 'settings', IPC.visionState, visionState)
}

/** Ingest one vision report: merge state, broadcast, and feed the timer. */
function applyVisionReport(patch: Partial<VisionState>): void {
  lastVisionReportAt = Date.now()
  const v = store.settings.vision
  visionState = {
    ...visionState,
    ...patch,
    available: true,
    enabled: v.enabled && v.privacyAccepted
  }
  if (visionState.enabled && visionState.facePresent) {
    visionState.lastSeenAt = Date.now()
  }
  if (process.env['BLINKBUDDY_SMOKE']) {
    const now = Date.now()
    if (now - lastSmokeVisionLogAt >= 3000) {
      lastSmokeVisionLogAt = now
      console.log(
        `[smoke:vision] report present=${visionState.facePresent} away=${visionState.lookingAway} err=${visionState.error ?? 'none'}`
      )
    }
  }
  sendVisionState()
  try {
    applyVisionToTimer(Date.now())
  } catch (error) {
    console.error('vision update failed', error)
  }
}

function createVisionWindow(): void {
  if (visionWindow && !visionWindow.isDestroyed()) return

  visionWindow = new BrowserWindow({
    width: 320,
    height: 240,
    show: false,
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      preload: visionPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  })

  visionWindow.on('closed', () => {
    visionWindow = null
  })

  attachSmokeLogging(visionWindow, 'vision')
  loadPage(visionWindow, 'vision')
}

function sendVisionConfig(): void {
  if (!visionWindow || visionWindow.isDestroyed()) return
  const v = store.settings.vision
  try {
    visionWindow.webContents.send(IPC.visionConfig, {
      batterySave: v.batterySave,
      blinkReminder: v.blinkReminder,
      yawOffset: v.yawOffset,
      pitchOffset: v.pitchOffset
    })
  } catch {}
}

function ensureVisionRunning(): void {
  const active = store.settings.vision.enabled && store.settings.vision.privacyAccepted
  visionState.enabled = active
  if (active) {
    createVisionWindow()
    sendVisionConfig()
  } else if (visionWindow && !visionWindow.isDestroyed()) {
    try {
      visionWindow.webContents.send(IPC.visionIdle)
    } catch {}
    visionWindow.close()
    visionWindow = null
  }
  sendVisionState()
}

function visionIdle(): void {
  if (visionWindow && !visionWindow.isDestroyed()) {
    try {
      visionWindow.webContents.send(IPC.visionIdle)
    } catch {}
    visionWindow.close()
    visionWindow = null
  }
}

function visionStart(): void {
  if (store.settings.vision.enabled && store.settings.vision.privacyAccepted) {
    createVisionWindow()
  }
}

function visionAvailable(now: number): boolean {
  // Detection is only trusted while reports keep arriving and the camera was
  // not denied. This is the fail-open rule (SafeEyes smart pause): an unknown
  // state must never freeze the work timer or fake an unverified break.
  return lastVisionReportAt > 0 && now - lastVisionReportAt <= VISION_STALE_MS && visionState.hasPermission !== false
}

function resumeIfPausedByVision(now: number): void {
  if (!pausedByVision) return
  pausedByVision = false
  engine.resume(now)
  updateTray()
  sendState()
}

function sendPetNudge(kind: PetNudgeEvent['kind'], blinksPerMin?: number): void {
  const payload: PetNudgeEvent = blinksPerMin !== undefined ? { kind, blinksPerMin } : { kind }
  broadcast(petWindow, 'pet', IPC.petNudge, payload)
}

function nudgeBreak(now: number): void {
  breakNudgedAt = now
  sendChime('lookaway')
  sendPetNudge('nudge')
  if (process.env['BLINKBUDDY_SMOKE']) {
    console.log('[smoke:vision] nudge sent')
  }
}

/** Ungrip the break: let the countdown resume and hand the digits back. */
function releaseBreakHold(now: number): void {
  if (!breakHolding) return
  breakHolding = false
  breakLastHoldTick = 0
  engine.resumeBreak(now)
  sendPetNudge('release')
  if (process.env['BLINKBUDDY_SMOKE']) {
    console.log('[smoke:vision] hold released')
  }
}

/** Drop every per-break tracking variable (break began, ended, or was skipped). */
function resetBreakTracking(): void {
  breakHasReports = false
  breakFirstReportAt = 0
  breakLookAwaySeen = false
  breakHolding = false
  breakHeldMs = 0
  breakLastHoldTick = 0
  breakNudgedAt = 0
  alertHold = false
  alertNudgedAt = 0
}

function applyVisionToTimer(now: number): void {
  const v = store.settings.vision
  const phase = engine.getPhase()
  // Phase transitions invalidate per-break tracking wherever they come from
  // (auto-start tick events, a manual pet-click start, skip, or snooze).
  if (phase !== lastKnownPhase) {
    lastKnownPhase = phase
    resetBreakTracking()
  }
  // Synthetic vision simulations run without a live vision window.
  if (!SYNTHETIC_VISION && (!v.enabled || !v.privacyAccepted)) {
    // Vision was switched off: never leave a break countdown frozen.
    releaseBreakHold(now)
    return
  }

  const fresh = visionAvailable(now)

  if (phase === 'ALERT') {
    alertHold = false
    alertNudgedAt = 0
    return
  }

  if (phase === 'BREAK_COUNTDOWN') {
    alertHold = false
    alertNudgedAt = 0
    if (!fresh) {
      // Detection went quiet: fail open, the countdown resumes.
      releaseBreakHold(now)
      return
    }
    const awayNow = visionState.lookingAway || !visionState.facePresent
    if (!breakHasReports) {
      breakHasReports = true
      breakFirstReportAt = now
      breakLookAwaySeen = awayNow
    } else if (!breakLookAwaySeen && awayNow) {
      breakLookAwaySeen = true
    }
    const graceMet = now - breakFirstReportAt >= VISION_VERIFY_GRACE_MS

    // Periodic "you are still here" nag: refreshed bubble + short sound.
    if (v.nudgeDuringBreak && !awayNow && graceMet && now - breakNudgedAt >= BREAK_NUDGE_INTERVAL_MS) {
      nudgeBreak(now)
    }

    // Hold: freeze the countdown while the user keeps looking at the screen,
    // budgeted by breakExtendSeconds so it can never hold them hostage.
    const remainingMs = engine.snapshot(now).remainingMs
    if (v.verifyBreak && !awayNow && remainingMs > 500) {
      if (!breakHolding) {
        breakHolding = true
        breakLastHoldTick = now
        sendPetNudge('hold')
        if (process.env['BLINKBUDDY_SMOKE']) {
          console.log('[smoke:vision] hold engaged')
        }
      } else {
        breakHeldMs += now - breakLastHoldTick
        breakLastHoldTick = now
      }
      engine.holdBreak(now)
      if (breakHeldMs >= v.breakExtendSeconds * 1000) {
        // Enough waiting: end the break normally (stats + completion events).
        breakHolding = false
        breakLastHoldTick = 0
        engine.endBreak(now)
        sendPetNudge('release')
        if (process.env['BLINKBUDDY_SMOKE']) {
          console.log('[smoke:vision] hold budget exhausted - break ends')
        }
        updateTray()
        sendState()
      }
      return
    }

    releaseBreakHold(now)
    return
  }

  if (phase === 'PAUSED' && pausedByVision) {
    // We own this pause: auto-resume when the user is back at the screen.
    // Detection unknown (stale/denied) also resumes - the pause must never trap.
    if (!v.requireFaceForWork || !fresh) {
      awaySince = null
      resumeIfPausedByVision(now)
      return
    }
    if (visionState.facePresent && !visionState.lookingAway) {
      awaySince = null
      visionState.awayMs = 0
      resumeIfPausedByVision(now)
    }
    return
  }

  if (phase !== 'WORKING') {
    awaySince = null
    workPresentSince = null
    if (pausedByVision && phase !== 'PAUSED') pausedByVision = false
    return
  }

  const atScreen = fresh && visionState.facePresent && !visionState.lookingAway
  if (atScreen) {
    if (workPresentSince === null) workPresentSince = now
    if (
      v.blinkReminder &&
      now - workPresentSince >= BLINK_WARMUP_MS &&
      visionState.blinksPerMin < v.minBlinksPerMinute &&
      now - lastBlinkNudgeAt >= BLINK_COOLDOWN_MS
    ) {
      lastBlinkNudgeAt = now
      sendPetNudge('blink', visionState.blinksPerMin)
    }
  } else {
    workPresentSince = null
  }

  if (!v.requireFaceForWork) {
    awaySince = null
    return
  }

  // WORKING with presence required. Unknown (stale/denied) => fail open.
  if (!fresh) {
    awaySince = null
    resumeIfPausedByVision(now)
    return
  }

  if (atScreen) {
    awaySince = null
    visionState.awayMs = 0
    resumeIfPausedByVision(now)
    return
  }

  if (awaySince === null) awaySince = now
  visionState.awayMs = now - awaySince
  if ((now - awaySince) / 1000 >= v.awayThresholdSeconds && !pausedByVision) {
    pausedByVision = true
    engine.pause(now)
    updateTray()
    sendState()
  }
}

/* ------------------------------------------------------------------ */
/* Settings side effects                                               */
/* ------------------------------------------------------------------ */

function applyLaunchAtStartup(enabled: boolean): void {
  if (process.platform === 'linux') {
    try {
      const autostartDir = path.join(app.getPath('home'), '.config', 'autostart')
      const desktopFile = path.join(autostartDir, 'blinkbuddy.desktop')
      if (enabled) {
        fs.mkdirSync(autostartDir, { recursive: true })
        const exec = process.env['APPIMAGE'] || process.execPath
        fs.writeFileSync(
          desktopFile,
          `[Desktop Entry]\nType=Application\nName=BlinkBuddy\nExec="${exec}"\nX-GNOME-Autostart-enabled=true\nTerminal=false\n`,
          'utf8'
        )
      } else if (fs.existsSync(desktopFile)) {
        fs.rmSync(desktopFile)
      }
    } catch (error) {
      console.error('Could not update Linux autostart entry', error)
    }
    return
  }
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      openAsHidden: true
    })
  } catch (error) {
    console.error('Could not update login item', error)
  }
}

function updateSettings(patch: Partial<Settings>): Settings {
  const before = store.settings
  const avatarChanged = typeof patch.avatarId === 'string' && patch.avatarId !== before.avatarId
  const cornerChanged = typeof patch.corner === 'string' && patch.corner !== before.corner
  const soundChanged = patch.soundEnabled !== undefined && patch.soundEnabled !== before.soundEnabled
  const launchChanged =
    patch.launchAtStartup !== undefined && patch.launchAtStartup !== before.launchAtStartup
  const timerKeys: (keyof Settings)[] = ['workMinutes', 'breakSeconds', 'autoStartBreak']
  const timerChanged = timerKeys.some((key) => patch[key] !== undefined && patch[key] !== before[key])
  const visionChanged = patch.vision !== undefined

  if (cornerChanged) patch = { ...patch, petPosition: null }

  const next = store.update(patch)

  if (timerChanged) {
    engine.setConfig(configFromSettings(next, HAPPY_MS), Date.now())
    store.touch()
  }
  if (launchChanged) applyLaunchAtStartup(next.launchAtStartup)
  if (cornerChanged || patch.petPosition === null) positionPet(false)

  if (avatarChanged || cornerChanged || soundChanged || timerChanged) {
    updateTray()
    sendState()
  }

  if (visionChanged) {
    ensureVisionRunning()
    // If presence requirements were just switched off, hand the pause back.
    if (
      pausedByVision &&
      (!next.vision.enabled || !next.vision.privacyAccepted || !next.vision.requireFaceForWork)
    ) {
      pausedByVision = false
      engine.resume(Date.now())
      updateTray()
      sendState()
    }
  }

  broadcastSettings()
  if (avatarChanged) {
    // Let the tray reflect the new pet name in its tooltip.
    updateTray()
  }
  return next
}

/* ------------------------------------------------------------------ */
/* Tray                                                                */
/* ------------------------------------------------------------------ */

function trayIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'tray.png')
    : path.join(app.getAppPath(), 'resources', 'tray.png')
}

function phaseLabel(state: TimerSnapshot): string {
  switch (state.phase) {
    case 'WORKING': {
      const mins = Math.floor(state.remainingMs / 60000)
      const secs = Math.floor((state.remainingMs % 60000) / 1000)
      return `Working — next break in ${mins}:${`${secs}`.padStart(2, '0')}`
    }
    case 'ALERT':
      return 'Break is due!'
    case 'BREAK_COUNTDOWN':
      return `Looking away — ${Math.ceil(state.remainingMs / 1000)}s left`
    case 'HAPPY':
      return 'Break complete'
    case 'SNOOZED':
      return `Snoozed — ${Math.ceil(state.remainingMs / 60000)} min left`
    case 'PAUSED':
      return 'Paused'
    default:
      return 'BlinkBuddy'
  }
}

function showOpen(options: Electron.OpenDialogOptions): ReturnType<typeof dialog.showOpenDialog> {
  return settingsWindow ? dialog.showOpenDialog(settingsWindow, options) : dialog.showOpenDialog(options)
}

function showSave(options: Electron.SaveDialogOptions): ReturnType<typeof dialog.showSaveDialog> {
  return settingsWindow ? dialog.showSaveDialog(settingsWindow, options) : dialog.showSaveDialog(options)
}

function createTray(): void {
  let icon = nativeImage.createFromPath(trayIconPath())
  if (icon.isEmpty()) {
    icon = nativeImage.createEmpty()
  }
  tray = new Tray(icon)
  tray.setToolTip('BlinkBuddy')
  tray.on('double-click', () => createSettingsWindow())
  updateTray()
}

function updateTray(): void {
  if (!tray) return
  const state = snapshot()
  const tip = `BlinkBuddy — ${phaseLabel(state)}`
  if (tip !== lastTooltip) {
    lastTooltip = tip
    tray.setToolTip(tip)
  }

  if (lastTrayPhase === state.phase) return
  lastTrayPhase = state.phase

  const isPaused = state.phase === 'PAUSED'
  const canSnooze =
    state.phase === 'ALERT' || state.phase === 'BREAK_COUNTDOWN' || state.phase === 'SNOOZED'
  const inBreak = state.phase === 'ALERT' || state.phase === 'BREAK_COUNTDOWN' || state.phase === 'SNOOZED'

  const menu = Menu.buildFromTemplate([
    { label: `BlinkBuddy — ${phaseLabel(state)}`, enabled: false },
    { label: `Today: ${state.breaksToday} breaks · Streak ${state.streak}`, enabled: false },
    { type: 'separator' },
    {
      label: `Start ${Math.round(state.breakMs / 1000)}-second break now`,
      click: () => {
        engine.startBreak(Date.now())
        store.touch()
        updateTray()
        sendState()
      }
    },
    {
      label: isPaused ? 'Resume timer' : 'Pause timer',
      click: () => {
        const now = Date.now()
        if (engine.getPhase() === 'PAUSED') engine.resume(now)
        else engine.pause(now)
        updateTray()
        sendState()
      }
    },
    {
      label: 'Snooze 5 minutes',
      enabled: canSnooze,
      click: () => {
        if (engine.snooze(Date.now(), SNOOZE_MS)) {
          updateTray()
          sendState()
        }
      }
    },
    {
      label: 'Skip break',
      enabled: inBreak || isPaused,
      click: () => {
        engine.skip(Date.now())
        store.touch()
        updateTray()
        sendState()
      }
    },
    { type: 'separator' },
    { label: 'Settings…', click: () => createSettingsWindow() },
    { label: 'Reset timer', click: () => {
      engine.reset(Date.now())
      updateTray()
      sendState()
    } },
    { type: 'separator' },
    {
      label: 'Quit BlinkBuddy',
      click: () => {
        app.quit()
      }
    }
  ])
  tray.setContextMenu(menu)
}

/* ------------------------------------------------------------------ */
/* Ticker                                                              */
/* ------------------------------------------------------------------ */

function handleEvents(events: string[]): void {
  if (events.includes('alert')) {
    sendChime('alert')
    if (lastChimePhase !== 'ALERT') {
      lastChimePhase = 'ALERT'
      broadcastVisionPhase(engine.getPhase())
      if (Notification.isSupported() && store.settings.autoStartBreak) {
        // A short system notification makes the reminder visible even while the
        // pet is behind a fullscreen window.
        try {
          new Notification({
            title: 'BlinkBuddy — eyes up!',
            body: 'Look at something 20 feet away for 20 seconds.',
            silent: true
          }).show()
        } catch {
          /* notifications are best effort */
        }
      }
    }
  }
  if (events.includes('break-start')) {
    lastChimePhase = 'BREAK_COUNTDOWN'
    resetBreakTracking()
    broadcastVisionPhase(engine.getPhase())
  }
  if (events.includes('break-complete')) {
    sendChime('complete')
    lastChimePhase = 'HAPPY'
    resetBreakTracking()
    broadcastVisionPhase(engine.getPhase())
  }
  if (events.includes('work-start')) {
    lastChimePhase = 'WORKING'
    pausedByVision = false
    awaySince = null
    resetBreakTracking()
    broadcastVisionPhase(engine.getPhase())
  }
}

function broadcastVisionPhase(phase: Phase): void {
  if (visionWindow && !visionWindow.isDestroyed()) {
    try {
      visionWindow.webContents.send(IPC.visionPhase, phase)
    } catch {}
  }
}

function startTicker(): void {
  if (ticker) clearInterval(ticker)
  ticker = setInterval(() => {
    const now = Date.now()
    try {
      applyVisionToTimer(now)
    } catch (error) {
      console.error('vision tick error', error)
    }
    const result = engine.tick(now)
    if (result.events.length) {
      handleEvents(result.events)
      broadcastVisionPhase(engine.getPhase())
    }
    if (result.changed) {
      store.touch()
      updateTray()
      broadcastVisionPhase(engine.getPhase())
    }
    const s2 = snapshot()
    const t2 = `BlinkBuddy — ${phaseLabel(s2)}`
    if (tray && t2 !== lastTooltip) {
      lastTooltip = t2
      tray.setToolTip(t2)
    }
    sendState()
    sendVisionState()
  }, 200)
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

function bootstrap(): Bootstrap {
  return {
    settings: store.settings,
    avatars: cachedAvatars,
    avatar: currentAvatar(),
    state: snapshot(),
    version: app.getVersion(),
    platform: process.platform
  }
}

function registerIpc(): void {
  ipcMain.handle(IPC.bootstrap, () => {
    lastVisionStateSent = ''
    setTimeout(sendVisionState, 50)
    return bootstrap()
  })

  ipcMain.handle(IPC.updateSettings, (_event, patch: Partial<Settings>) => {
    try {
      const next = updateSettings(patch && typeof patch === 'object' ? patch : {})
      return { ok: true, settings: next, avatar: currentAvatar() }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not save settings' }
    }
  })

  ipcMain.on(IPC.startBreak, () => {
    engine.startBreak(Date.now())
    store.touch()
    updateTray()
    sendState()
  })

  ipcMain.on(IPC.snooze, () => {
    if (engine.snooze(Date.now(), SNOOZE_MS)) {
      updateTray()
      sendState()
    }
  })

  ipcMain.on(IPC.skip, () => {
    engine.skip(Date.now())
    store.touch()
    updateTray()
    sendState()
  })

  ipcMain.on(IPC.pause, () => {
    engine.pause(Date.now())
    updateTray()
    sendState()
  })

  ipcMain.on(IPC.resume, () => {
    engine.resume(Date.now())
    updateTray()
    sendState()
  })

  ipcMain.on(IPC.setClickThrough, (_event, ignore: boolean) => {
    if (!petWindow || petWindow.isDestroyed()) return
    petWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true })
  })

  ipcMain.on(IPC.movePet, (_event, point: { x: number; y: number }) => {
    if (!petWindow || petWindow.isDestroyed()) return
    const { x, y } = clampToVisible(point.x, point.y)
    petWindow.setPosition(x, y, false)
  })

  ipcMain.on(IPC.savePetPosition, () => {
    if (!petWindow || petWindow.isDestroyed()) return
    const [x, y] = petWindow.getPosition()
    store.update({ petPosition: { x, y } })
    broadcastSettings()
  })

  ipcMain.on(IPC.resetPetPosition, () => {
    store.update({ petPosition: null })
    positionPet(false)
    broadcastSettings()
  })

  ipcMain.on(IPC.openSettings, () => createSettingsWindow())
  ipcMain.on(IPC.closeSettings, () => settingsWindow?.close())
  ipcMain.on(IPC.quit, () => {
    app.quit()
  })

  ipcMain.on(IPC.visionReady, () => {
    ensureVisionRunning()
    sendVisionConfig()
  })

  ipcMain.on(IPC.visionIdle, () => {
    visionIdle()
  })

  ipcMain.on(IPC.visionStart, () => {
    visionStart()
  })

  ipcMain.on(IPC.visionUpdate, (_event, data: Partial<VisionState>) => {
    if (!data || typeof data !== 'object') return
    applyVisionReport(data)
  })

  ipcMain.handle(IPC.visionRequestPermission, async () => {
    try {
      if (process.platform === 'darwin') {
        const status = systemPreferences.getMediaAccessStatus('camera')
        if (status !== 'granted') {
          const granted = await systemPreferences.askForMediaAccess('camera')
          if (!granted) {
            return { ok: false, error: 'Camera access is denied in System Settings.' }
          }
        }
      }
      updateSettings({ vision: { ...store.settings.vision, privacyAccepted: true, enabled: true } })
      ensureVisionRunning()
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not request camera access.' }
    }
  })

  ipcMain.handle(IPC.addAvatar, async () => {
    const result = await showOpen({
      title: 'Add your own avatar',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'apng', 'svg'] }]
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true }
    return importAvatarFile(result.filePaths[0])
  })

  ipcMain.handle(IPC.addAvatarPath, async (_event, filePath: string) => {
    if (typeof filePath !== 'string' || !filePath) return { ok: false, error: 'No file path received.' }
    try {
      if (fs.statSync(filePath).isDirectory()) {
        const imported = await avatars.importPackFolder(filePath)
        if (!imported.ok || !imported.pack) return imported
        await refreshAvatars()
        updateSettings({ avatarId: imported.pack.id })
        return { ok: true, pack: imported.pack, avatars: cachedAvatars }
      }
    } catch {
      // Fall through to the single-image importer, which reports a useful error.
    }
    return importAvatarFile(filePath)
  })

  ipcMain.handle(IPC.importPack, async () => {
    const result = await showOpen({
      title: 'Import an avatar pack folder',
      properties: ['openDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true }
    const imported = await avatars.importPackFolder(result.filePaths[0])
    if (!imported.ok || !imported.pack) return imported
    await refreshAvatars()
    updateSettings({ avatarId: imported.pack.id })
    return { ok: true, pack: imported.pack, avatars: cachedAvatars }
  })

  ipcMain.handle(IPC.removeAvatar, async (_event, id: string) => {
    const removed = await avatars.remove(id)
    if (!removed) return { ok: false, error: 'Only custom avatars can be removed.' }
    await refreshAvatars()
    broadcastSettings()
    return { ok: true, avatars: cachedAvatars }
  })

  ipcMain.handle(IPC.openAvatarsFolder, async () => {
    await avatars.ensureDir()
    await shell.openPath(avatars.dir)
    return true
  })

  ipcMain.handle(IPC.saveShareCard, async (_event, dataUrl: string) => {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
      return { ok: false, error: 'Invalid image data.' }
    }
    const result = await showSave({
      title: 'Save your BlinkBuddy card',
      defaultPath: path.join(app.getPath('pictures'), `blinkbuddy-${new Date().toISOString().slice(0, 10)}.png`),
      filters: [{ name: 'PNG image', extensions: ['png'] }]
    })
    if (result.canceled || !result.filePath) return { ok: false, canceled: true }
    try {
      fs.writeFileSync(result.filePath, Buffer.from(dataUrl.split(',')[1], 'base64'))
      return { ok: true, path: result.filePath }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not save the card.' }
    }
  })
}

async function importAvatarFile(filePath: string): Promise<unknown> {
  const imported = await avatars.importFile(filePath)
  if (!imported.ok || !imported.pack) return imported
  await refreshAvatars()
  updateSettings({ avatarId: imported.pack.id })
  return { ok: true, pack: imported.pack, avatars: cachedAvatars }
}

function attachSmokeLogging(win: BrowserWindow, name: string): void {
  if (!process.env['BLINKBUDDY_SMOKE']) return
  console.log(`[smoke:${name}] window created`)
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[smoke:${name}] console(${level}) ${message} (${sourceId}:${line})`)
  })
  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    console.error(`[smoke:${name}] failed to load ${url}: ${description} (${code})`)
  })
  win.webContents.on('did-finish-load', () => {
    console.log(`[smoke:${name}] did-finish-load`)
  })
  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`[smoke:${name}] preload error ${preloadPath}:`, error)
  })
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[smoke:${name}] renderer gone`, JSON.stringify(details))
  })
  win.on('closed', () => {
    console.log(`[smoke:${name}] closed`)
  })
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Smoke-only regression check for presence pause/resume. The vision window is
 * left disabled so synthetic reports are the only input - this also proves the
 * fail-open rules without a camera.
 */
async function runPauseSim(): Promise<void> {
  console.log('[smoke:pause] sim start (vision window off; reports are synthetic)')
  // Real camera reports must not race the synthetic ones.
  store.update({
    vision: {
      ...store.settings.vision,
      enabled: false,
      requireFaceForWork: true,
      awayThresholdSeconds: 5
    }
  })
  ensureVisionRunning()
  await delay(300)

  const deliver = (facePresent: boolean, lookingAway = false): void =>
    applyVisionReport({ facePresent, lookingAway, hasPermission: true })

  const phasePresent = (): void => {
    deliver(true)
    console.log('[smoke:pause] presence ok, phase:', engine.getPhase())
  }
  phasePresent()
  await delay(400)

  // User walks away: 5 s threshold -> expect PAUSED by vision.
  const awayStart = Date.now()
  let awayLoop = 0
  while (Date.now() - awayStart < 7000) {
    deliver(false)
    awayLoop += 1
    if (engine.getPhase() === 'PAUSED') break
    await delay(400)
  }
  const pausedOk = engine.getPhase() === 'PAUSED' && pausedByVision
  console.log(`[smoke:pause] pause after ${awayLoop} away reports: paused=${pausedOk} expected=true`)

  // User returns: expect PAUSED -> WORKING again (the regression Fix).
  const backStart = Date.now()
  while (Date.now() - backStart < 4000) {
    deliver(true)
    if (engine.getPhase() === 'WORKING' && !pausedByVision) break
    await delay(400)
  }
  const resumedOk = engine.getPhase() === 'WORKING' && !pausedByVision
  console.log(`[smoke:pause] user returned: resumed=${resumedOk} expected=true`)

  console.log(`[smoke:pause] ${pausedOk && resumedOk ? 'PASS' : 'FAIL'}`)
}

/**
 * Smoke-only check for the break hold semantics. Synthetic "still looking at
 * the screen" reports run through a real break: the countdown must freeze,
 * the nag must fire once the grace period passes, and finally looking away
 * must release the hold so the digits start moving again.
 */
async function runNudgeSim(): Promise<void> {
  console.log('[smoke:nudge] sim start (vision window off; reports are synthetic)')
  store.update({
    vision: { ...store.settings.vision, enabled: false, requireFaceForWork: true }
  })
  ensureVisionRunning()
  await delay(300)

  engine.startBreak(Date.now())
  await delay(200)
  const snapStart = engine.snapshot(Date.now())
  const deliver = (lookingAway: boolean): void =>
    applyVisionReport({ facePresent: !lookingAway, lookingAway, hasPermission: true })

  // Stay on screen: the hold should engage promptly.
  let engagedOk = false
  const engageStart = Date.now()
  while (Date.now() - engageStart < 3000) {
    deliver(false)
    if (breakHolding) {
      engagedOk = true
      break
    }
    await delay(250)
  }
  const frozenMs = engine.snapshot(Date.now()).remainingMs
  const frozenOk = engine.getPhase() === 'BREAK_COUNTDOWN' && frozenMs >= snapStart.remainingMs - 1500
  console.log(
    `[smoke:nudge] hold engaged=${engagedOk} remaining=${frozenMs} (start ${snapStart.remainingMs}) expecting freeze`
  )

  // Wait out the 5 s grace so the periodic nag fires while held.
  const nagDeadline = Date.now() + 12_000
  while (Date.now() < nagDeadline && breakNudgedAt === 0) {
    deliver(false)
    await delay(250)
  }
  const nudgedOk = breakNudgedAt > 0 && breakHolding
  console.log(`[smoke:nudge] nag while held: nudged=${nudgedOk}`)

  // Look away: release, then the countdown must start ticking down again.
  const releaseStart = Date.now()
  while (Date.now() - releaseStart < 3000 && breakHolding) {
    deliver(true)
    await delay(200)
  }
  const releasedOk = !breakHolding
  await delay(1800)
  const resumedMs = engine.snapshot(Date.now()).remainingMs
  const resumedOk = releasedOk && resumedMs < frozenMs - 1000
  console.log(`[smoke:nudge] released=${releasedOk} remaining after release=${resumedMs} (frozen was ${frozenMs})`)

  const pass = engagedOk && frozenOk && nudgedOk && resumedOk
  console.log(`[smoke:nudge] ${pass ? 'PASS' : 'FAIL'}`)
}

function runSmokeCheck(): void {
  setTimeout(() => {
    if (process.env['BLINKBUDDY_SMOKE'] === 'pause') {
      void runPauseSim().then(() => app.quit())
      return
    }
    if (process.env['BLINKBUDDY_SMOKE'] === 'nudge') {
      void runNudgeSim().then(() => app.quit())
      return
    }
    // Sim variants persist their settings tweaks into the disposable profile;
    // real-camera runs always restart from the on-by-default vision state.
    store.update({
      onboardingCompleted: true,
      vision: { ...store.settings.vision, enabled: true, privacyAccepted: true }
    })
    ensureVisionRunning()
    createSettingsWindow()
    setTimeout(async () => {
      const targets: Array<[string, BrowserWindow | null]> = [
        ['pet', petWindow],
        ['settings', settingsWindow]
      ]
      const inspect = async (name: string, win: BrowserWindow): Promise<void> => {
        try {
          const info = await win.webContents.executeJavaScript(`({
            title: document.title,
            hasApi: Boolean(window.api),
            rootChildren: document.getElementById('root')?.childElementCount ?? 0,
            sections: document.querySelectorAll('.section-block').length,
            avatarTiles: document.querySelectorAll('.avatar-tile').length,
            bubble: document.querySelector('.bubble-text')?.textContent ?? null,
            countdown: document.querySelector('.countdown-number')?.textContent ?? null,
            text: (document.body.innerText || '').slice(0, 160)
          })`)
          console.log(`[smoke:${name}] dom`, JSON.stringify(info))
        } catch (error) {
          console.error(`[smoke:${name}] could not inspect DOM`, error)
        }
        try {
          const image = await win.capturePage()
          const target = path.join(app.getPath('temp'), `blinkbuddy-smoke-${name}.png`)
          fs.writeFileSync(target, image.toPNG())
          console.log(`[smoke] captured ${target}`)
        } catch (error) {
          console.error(`[smoke] could not capture ${name}`, error)
        }
      }

      for (const [name, win] of targets) {
        if (win && !win.isDestroyed()) await inspect(name, win)
      }

      if (process.env['BLINKBUDDY_SMOKE'] === 'break') {
        engine.startBreak(Date.now())
        store.touch()
        updateTray()
        sendState()
        await delay(1500)
        console.log('[smoke] countdown snapshot', JSON.stringify(snapshot()))
        if (petWindow) await inspect('pet-countdown', petWindow)
        await delay(20500)
        console.log('[smoke] after countdown', JSON.stringify(snapshot()))
        if (petWindow) await inspect('pet-happy', petWindow)
        if (settingsWindow) await inspect('settings-happy', settingsWindow)
        console.log('[smoke] persisted stats', JSON.stringify(store.settings.stats))
      }

      console.log(
        '[smoke] pre-quit',
        JSON.stringify({
          pet: petWindow && !petWindow.isDestroyed(),
          settings: settingsWindow && !settingsWindow.isDestroyed(),
          vision: visionWindow && !visionWindow.isDestroyed()
        })
      )
      app.quit()
    }, 3000)
  }, 1200)
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

async function init(): Promise<void> {
  Menu.setApplicationMenu(null)

  store = new SettingsStore(app.getPath('userData'))
  avatars = new AvatarManager(app.getPath('userData'))
  await avatars.ensureDir()
  await refreshAvatars()

  const settings = store.settings
  engine = new TimerEngine(configFromSettings(settings, HAPPY_MS), settings.stats, Date.now())

  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    // 'media' covers camera access in Electron; allow it for all our windows.
    callback(permission === 'media')
  })

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media'
  })

  protocol.handle('blinkbuddy-avatar', async (request) => {
    try {
      const url = new URL(request.url)
      const id = url.hostname
      const fileName = url.pathname.replace(/^\//, '')
      const file = await avatars.resolveFile(id, fileName)
      if (!file) return new Response('Not found', { status: 404 })
      return new Response(new Uint8Array(file.data), {
        headers: { 'content-type': file.mime, 'cache-control': 'no-cache' }
      })
    } catch {
      return new Response('Bad request', { status: 400 })
    }
  })

  // Serves locally bundled MediaPipe WASM & model assets so vision works offline.
  protocol.handle('blinkbuddy-model', async (request) => {
    try {
      const url = new URL(request.url)
      const raw = decodeURIComponent(url.pathname.replace(/^\//, ''))
      const rel = raw.startsWith('models/') ? raw.slice('models/'.length) : raw
      if (!rel || rel.includes('..')) {
        return new Response('Not found', { status: 404 })
      }
      const base = path.resolve(modelsBasePath())
      const resolved = path.resolve(base, rel)
      if (!resolved.startsWith(base + path.sep)) {
        return new Response('Not found', { status: 404 })
      }
      const data = await fs.promises.readFile(resolved)
      const ext = path.extname(resolved).toLowerCase()
      const mime =
        ext === '.wasm'
          ? 'application/wasm'
          : ext === '.js' || ext === '.mjs'
            ? 'application/javascript'
            : ext === '.json'
              ? 'application/json'
              : 'application/octet-stream'
      return new Response(new Uint8Array(data), {
        headers: { 'content-type': mime, 'cache-control': 'public, max-age=604800' }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  applyLaunchAtStartup(settings.launchAtStartup)
  createPetWindow()
  createTray()
  registerIpc()
  ensureVisionRunning()
  startTicker()
  if (!SMOKE && !settings.onboardingCompleted) {
    createSettingsWindow()
  }
  try {
    powerMonitor.on('on-battery' as any, () => {
      if (store.settings.vision.enabled && store.settings.vision.batterySave) {
        // Battery-aware: prefer idle when not needed; vision window will self-adapt
      }
    })
  } catch {}

  screen.on('display-removed', () => positionPet(false))
  screen.on('display-metrics-changed', () => {
    if (store.settings.petPosition) positionPet(true)
    else positionPet(false)
  })

  if (process.env['BLINKBUDDY_SMOKE']) {
    smokeTimer = setTimeout(() => runSmokeCheck(), 0)
  }
}

if (!SINGLE_INSTANCE) {
  console.warn('Another BlinkBuddy instance is already running - quitting.')
  app.quit()
} else {
  app.on('second-instance', () => {
    createSettingsWindow()
    if (petWindow) petWindow.showInactive()
  })

  app.whenReady().then(init).catch((error) => {
    console.error('Failed to start BlinkBuddy', error)
    app.quit()
  })

  if (SMOKE) {
    // Self-terminate so automated smoke runs never leak the camera or a lock.
    setTimeout(() => {
      console.log('[smoke] lifetime reached - quitting')
      app.quit()
    }, 30_000)
  }

  app.on('activate', () => {
    if (!petWindow) createPetWindow()
  })

  // Tray-only app: closing windows must not quit.
  app.on('window-all-closed', () => {
    if (SMOKE) console.log('[smoke] window-all-closed')
    if (process.platform === 'darwin') return
  })

  app.on('before-quit', () => {
    if (SMOKE) console.log('[smoke] before-quit')
    if (ticker) clearInterval(ticker)
    if (smokeTimer) clearTimeout(smokeTimer)
    store?.flush()
  })

  app.on('will-quit', () => {
    if (SMOKE) console.log('[smoke] will-quit')
  })

  process.on('uncaughtException', (error) => {
    console.error('Uncaught exception', error)
  })
}
