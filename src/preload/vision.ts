import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'
import type { VisionConfig } from '../shared/types'

contextBridge.exposeInMainWorld('vision', {
  update: (state: unknown) => ipcRenderer.send(IPC.visionUpdate, state),
  ready: () => ipcRenderer.send(IPC.visionReady),
  onForceStart: (callback: () => void) => {
    const handler = (_event: IpcRendererEvent) => callback()
    ipcRenderer.on(IPC.visionForceStart, handler)
    return () => ipcRenderer.removeListener(IPC.visionForceStart, handler)
  },
  onIdle: (callback: () => void) => {
    const handler = (_event: IpcRendererEvent) => callback()
    ipcRenderer.on(IPC.visionIdle, handler)
    return () => ipcRenderer.removeListener(IPC.visionIdle, handler)
  },
  onStart: (callback: () => void) => {
    const handler = (_event: IpcRendererEvent) => callback()
    ipcRenderer.on(IPC.visionStart, handler)
    return () => ipcRenderer.removeListener(IPC.visionStart, handler)
  },
  onPhase: (callback: (phase: string) => void) => {
    const handler = (_event: IpcRendererEvent, phase: string) => callback(phase)
    ipcRenderer.on(IPC.visionPhase, handler)
    return () => ipcRenderer.removeListener(IPC.visionPhase, handler)
  },
  onConfig: (callback: (config: VisionConfig) => void) => {
    const handler = (_event: IpcRendererEvent, config: VisionConfig) => callback(config)
    ipcRenderer.on(IPC.visionConfig, handler)
    return () => ipcRenderer.removeListener(IPC.visionConfig, handler)
  }
})
