import type { Lookout20Api } from '../preload/index'

declare global {
  interface Window {
    api: Lookout20Api
  }
}

export {}
