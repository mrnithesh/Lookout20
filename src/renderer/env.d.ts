import type { BlinkBuddyApi } from '../preload/index'

declare global {
  interface Window {
    api: BlinkBuddyApi
  }
}

export {}
