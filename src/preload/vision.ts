import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'

contextBridge.exposeInMainWorld('vision', {
  update: (state: unknown) => ipcRenderer.send(IPC.visionUpdate, state),
  ready: () => ipcRenderer.send(IPC.visionReady),
  onForceStart: (callback: () => void) => {
    const handler = (_event: IpcRendererEvent) => callback()
    ipcRenderer.on(IPC.visionForceStart, handler)
    return () => ipcRenderer.removeListener(IPC.visionForceStart, handler)
  }
})
