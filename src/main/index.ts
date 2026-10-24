import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  protocol,
  screen,
  shell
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
  Corner,
  MessageGroup,
  Phase,
  Settings,
  TimerSnapshot
} from '../shared/types'
import { MESSAGE_GROUPS } from '../shared/types'

const PET_WIDTH = 320
const PET_HEIGHT = 360
const EDGE_MARGIN = 16
const SINGLE_INSTANCE = app.requestSingleInstanceLock()

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'blinkbuddy-avatar',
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

function isDev(): boolean {
  return !app.isPackaged
}

function rendererUrl(page: string): string | null {
  const base = process.env['ELECTRON_RENDERER_URL']
  return base ? `${base}/${page}/index.html` : null
}

function loadPage(win: BrowserWindow, page: 'pet' | 'settings'): void {
  const url = rendererUrl(page)
  if (isDev() && url) void win.loadURL(url)
  else void win.loadFile(path.join(__dirname, `../renderer/${page}/index.html`))
}

function preloadPath(): string {
  return path.join(__dirname, '../preload/index.js')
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
    width: 980,
    height: 780,
    minWidth: 760,
    minHeight: 600,
    show: false,
    title: 'BlinkBuddy Settings',
    backgroundColor: '#0b1220',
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

function snapshot(): TimerSnapshot {
  return engine.snapshot(Date.now())
}

function sendState(): void {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send(IPC.stateChanged, snapshot())
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send(IPC.stateChanged, snapshot())
  }
}

function broadcastSettings(): void {
  const settings = store.settings
  for (const win of [petWindow, settingsWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send(IPC.settingsChanged, settings)
  }
  sendAvatar()
}

function sendAvatar(): void {
  const avatar = currentAvatar()
  for (const win of [petWindow, settingsWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send(IPC.avatarChanged, avatar)
  }
}

function sendChime(kind: 'alert' | 'complete'): void {
  if (!store.settings.soundEnabled) return
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send(IPC.chime, kind)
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
  tray.setToolTip(`BlinkBuddy — ${phaseLabel(state)}`)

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
  if (events.includes('break-start')) lastChimePhase = 'BREAK_COUNTDOWN'
  if (events.includes('break-complete')) {
    sendChime('complete')
    lastChimePhase = 'HAPPY'
  }
  if (events.includes('work-start')) lastChimePhase = 'WORKING'
}

function startTicker(): void {
  if (ticker) clearInterval(ticker)
  ticker = setInterval(() => {
    const now = Date.now()
    const result = engine.tick(now)
    if (result.events.length) handleEvents(result.events)
    if (result.changed) {
      store.touch()
      updateTray()
    }
    if (tray) tray.setToolTip(`BlinkBuddy — ${phaseLabel(snapshot())}`)
    sendState()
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
  ipcMain.handle(IPC.bootstrap, () => bootstrap())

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
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[smoke:${name}] console(${level}) ${message} (${sourceId}:${line})`)
  })
  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    console.error(`[smoke:${name}] failed to load ${url}: ${description} (${code})`)
  })
  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`[smoke:${name}] preload error ${preloadPath}:`, error)
  })
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function runSmokeCheck(): void {
  setTimeout(() => {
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
            cards: document.querySelectorAll('.card').length,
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

  applyLaunchAtStartup(settings.launchAtStartup)
  createPetWindow()
  createTray()
  registerIpc()
  startTicker()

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

  app.on('activate', () => {
    if (!petWindow) createPetWindow()
  })

  // Tray-only app: closing windows must not quit.
  app.on('window-all-closed', () => {
    if (process.platform === 'darwin') return
  })

  app.on('before-quit', () => {
    if (ticker) clearInterval(ticker)
    if (smokeTimer) clearTimeout(smokeTimer)
    store?.flush()
  })

  process.on('uncaughtException', (error) => {
    console.error('Uncaught exception', error)
  })
}
