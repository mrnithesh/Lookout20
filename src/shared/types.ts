export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export type Phase =
  | 'WORKING'
  | 'ALERT'
  | 'BREAK_COUNTDOWN'
  | 'HAPPY'
  | 'PAUSED'
  | 'SNOOZED'

/** The five visual states an avatar pack can provide artwork for. */
export type AvatarState = 'idle' | 'alert' | 'counting' | 'happy' | 'sleeping'

export const AVATAR_STATES: AvatarState[] = ['idle', 'alert', 'counting', 'happy', 'sleeping']

export type MessageGroup = 'alert' | 'counting' | 'happy' | 'snooze' | 'idle' | 'redirect'

export type Motion = 'breathe' | 'bounce' | 'wiggle' | 'dance' | 'shake' | 'tilt'

export const MOTIONS: Motion[] = ['breathe', 'bounce', 'wiggle', 'dance', 'shake', 'tilt']

export const MESSAGE_GROUPS: MessageGroup[] = ['alert', 'counting', 'happy', 'snooze', 'idle', 'redirect']

export type MessageOverrides = Partial<Record<MessageGroup, string[]>>

export interface Stats {
  breaksToday: number
  /** Local YYYY-MM-DD the daily count belongs to. */
  breaksDate: string
  streak: number
  /** Local YYYY-MM-DD of the last completed break. */
  lastBreakDate: string | null
  totalBreaks: number
}

export interface PetPosition {
  x: number
  y: number
}

export interface VisionSettings {
  enabled: boolean
  privacyAccepted: boolean
  /** Count work time only when a face is present. */
  requireFaceForWork: boolean
  /** Consider user away after this many seconds without a face. */
  awayThresholdSeconds: number
  /** Verify user looked away during breaks and extend if not. */
  verifyBreak: boolean
  /** How many seconds to extend the break if verification fails. */
  breakExtendSeconds: number
  /** Talk to the user (bubble + sound) while they stay on screen during a break. */
  nudgeDuringBreak: boolean
}

export interface Settings {
  workMinutes: number
  breakSeconds: number
  autoStartBreak: boolean
  soundEnabled: boolean
  /** 0 to 1 */
  volume: number
  avatarId: string
  corner: Corner
  launchAtStartup: boolean
  /** Edited message lists, keyed by avatar id. Missing groups fall back to pack defaults. */
  messagesByAvatar: Record<string, MessageOverrides>
  /** Last dragged position. Null means "use the selected corner". */
  petPosition: PetPosition | null
  stats: Stats
  vision: VisionSettings
}

export interface VisionState {
  available: boolean
  enabled: boolean
  hasPermission: boolean | null
  facePresent: boolean
  lookingAway: boolean
  awayMs: number
  lastSeenAt: number | null
  error: string | null
}

export interface AvatarPack {
  id: string
  name: string
  builtin: boolean
  /** URLs for custom packs. Built-ins render with their bundled SVG artwork. */
  states: Partial<Record<AvatarState, string>>
  fallback: string | null
  motion: Partial<Record<AvatarState, Motion>>
  messages: Record<MessageGroup, string[]>
}

export interface TimerSnapshot {
  phase: Phase
  /** Phase that was active before pausing, for menus and labels. */
  pausedFrom: Phase | null
  /** Milliseconds left in the current phase. 0 for ALERT. */
  remainingMs: number
  workMs: number
  breakMs: number
  happyMs: number
  streak: number
  breaksToday: number
  totalBreaks: number
}

export interface Bootstrap {
  settings: Settings
  avatars: AvatarPack[]
  avatar: AvatarPack
  state: TimerSnapshot
  version: string
  platform: string
}

export type ChimeKind = 'alert' | 'complete' | 'lookaway'

export type TimerEvent =
  | 'alert'
  | 'break-start'
  | 'break-complete'
  | 'work-start'
  | 'snooze-ended'

export interface TimerTickResult {
  events: TimerEvent[]
  changed: boolean
}
