import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC } from '../shared/ipc'
import type {
  AvatarPack,
  Bootstrap,
  ChimeKind,
  PetNudgeEvent,
  Settings,
  TimerSnapshot,
  VisionState
} from '../shared/types'

export interface BlinkBuddyApi {
  getBootstrap: () => Promise<Bootstrap>
  updateSettings: (patch: Partial<Settings>) => Promise<{
    ok: boolean
    settings?: Settings
    avatar?: AvatarPack
    error?: string
  }>
  onState: (callback: (state: TimerSnapshot) => void) => () => void
  onSettings: (callback: (settings: Settings) => void) => () => void
  onAvatar: (callback: (avatar: AvatarPack) => void) => () => void
  onChime: (callback: (kind: ChimeKind) => void) => () => void
  onVision: (callback: (state: VisionState) => void) => () => void
  /** Pet nudge (hold/nudge/release) while the user stays on screen during a break. */
  onNudge: (callback: (event: PetNudgeEvent) => void) => () => void
  startBreak: () => void
  snooze: () => void
  skip: () => void
  pause: () => void
  resume: () => void
  setClickThrough: (ignore: boolean) => void
  movePet: (x: number, y: number) => void
  savePetPosition: () => void
  resetPetPosition: () => void
  openSettings: () => void
  closeSettings: () => void
  quit: () => void
  addAvatar: () => Promise<AvatarResult>
  addAvatarPath: (file: File) => Promise<AvatarResult>
  importPack: () => Promise<AvatarResult>
  removeAvatar: (id: string) => Promise<{ ok: boolean; error?: string; avatars?: AvatarPack[] }>
  openAvatarsFolder: () => Promise<boolean>
  saveShareCard: (dataUrl: string) => Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }>
  requestVisionPermission: () => Promise<{ ok: boolean; error?: string }>
}

export interface AvatarResult {
  ok: boolean
  error?: string
  canceled?: boolean
  pack?: AvatarPack
  avatars?: AvatarPack[]
}

const api: BlinkBuddyApi = {
  getBootstrap: () => ipcRenderer.invoke(IPC.bootstrap),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  onState: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, state: TimerSnapshot): void => callback(state)
    ipcRenderer.on(IPC.stateChanged, handler)
    return () => ipcRenderer.removeListener(IPC.stateChanged, handler)
  },
  onSettings: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, settings: Settings): void => callback(settings)
    ipcRenderer.on(IPC.settingsChanged, handler)
    return () => ipcRenderer.removeListener(IPC.settingsChanged, handler)
  },
  onAvatar: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, avatar: AvatarPack): void => callback(avatar)
    ipcRenderer.on(IPC.avatarChanged, handler)
    return () => ipcRenderer.removeListener(IPC.avatarChanged, handler)
  },
  onChime: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, kind: ChimeKind): void => callback(kind)
    ipcRenderer.on(IPC.chime, handler)
    return () => ipcRenderer.removeListener(IPC.chime, handler)
  },
  onVision: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, state: VisionState): void => callback(state)
    ipcRenderer.on(IPC.visionState, handler)
    return () => ipcRenderer.removeListener(IPC.visionState, handler)
  },
  onNudge: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PetNudgeEvent): void => callback(payload)
    ipcRenderer.on(IPC.petNudge, handler)
    return () => ipcRenderer.removeListener(IPC.petNudge, handler)
  },
  startBreak: () => ipcRenderer.send(IPC.startBreak),
  snooze: () => ipcRenderer.send(IPC.snooze),
  skip: () => ipcRenderer.send(IPC.skip),
  pause: () => ipcRenderer.send(IPC.pause),
  resume: () => ipcRenderer.send(IPC.resume),
  setClickThrough: (ignore) => ipcRenderer.send(IPC.setClickThrough, ignore),
  movePet: (x, y) => ipcRenderer.send(IPC.movePet, { x, y }),
  savePetPosition: () => ipcRenderer.send(IPC.savePetPosition),
  resetPetPosition: () => ipcRenderer.send(IPC.resetPetPosition),
  openSettings: () => ipcRenderer.send(IPC.openSettings),
  closeSettings: () => ipcRenderer.send(IPC.closeSettings),
  quit: () => ipcRenderer.send(IPC.quit),
  addAvatar: () => ipcRenderer.invoke(IPC.addAvatar),
  addAvatarPath: (file) => ipcRenderer.invoke(IPC.addAvatarPath, webUtils.getPathForFile(file)),
  importPack: () => ipcRenderer.invoke(IPC.importPack),
  removeAvatar: (id) => ipcRenderer.invoke(IPC.removeAvatar, id),
  openAvatarsFolder: () => ipcRenderer.invoke(IPC.openAvatarsFolder),
  saveShareCard: (dataUrl) => ipcRenderer.invoke(IPC.saveShareCard, dataUrl),
  requestVisionPermission: () => ipcRenderer.invoke(IPC.visionRequestPermission)
}

contextBridge.exposeInMainWorld('api', api)
