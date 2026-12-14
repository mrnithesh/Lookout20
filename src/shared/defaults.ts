import type {
  AvatarPack,
  MessageGroup,
  Settings,
  VisionSettings
} from './types'

export const WORK_MINUTES_DEFAULT = 20
export const BREAK_SECONDS_DEFAULT = 20
export const HAPPY_MS = 9000
export const SNOOZE_MS = 5 * 60 * 1000

export const DEFAULT_VISION: VisionSettings = {
  enabled: false,
  privacyAccepted: false,
  requireFaceForWork: true,
  awayThresholdSeconds: 20,
  verifyBreak: true,
  breakExtendSeconds: 40,
  nudgeDuringBreak: true,
  blinkReminder: true,
  minBlinksPerMinute: 8,
  batterySave: true,
  yawOffset: 0,
  pitchOffset: 0
}

export const DEFAULT_SETTINGS: Settings = {
  workMinutes: WORK_MINUTES_DEFAULT,
  breakSeconds: BREAK_SECONDS_DEFAULT,
  autoStartBreak: true,
  soundEnabled: true,
  volume: 0.6,
  avatarId: 'cat',
  corner: 'bottom-right',
  launchAtStartup: false,
  messagesByAvatar: {},
  petPosition: null,
  stats: {
    breaksToday: 0,
    breaksDate: '',
    streak: 0,
    lastBreakDate: null,
    totalBreaks: 0
  },
  vision: { ...DEFAULT_VISION },
  onboardingCompleted: false
}

const sharedCounting = [
  'Look out a window or across the room · {seconds}s left.',
  'Soften your gaze on something 20 feet away ({seconds}s).',
  'Let your eyes rest in the distance · {seconds}s to go.',
  'Unfocus from the screen for {seconds} more seconds.'
]

const sharedHappy = [
  'Nice break — your eyes are refreshed.',
  'Back to focus. Day streak: {streak}.',
  'All rested up. Ready when you are.',
  'Eyes thank you! Streak: {streak}.'
]

const sharedAlert = [
  'Time for an eye break — look 20 feet away for 20 seconds.',
  'Pause for a moment and gaze at something far away.',
  '20-20-20 check-in: pick a distant spot for 20 seconds.',
  'Quick rest for your eyes — look across the room.'
]

const sharedSnooze = [
  'Got it — {name} will remind you again in 5 minutes.',
  'Snoozed for 5 minutes. Try to blink a bit meanwhile!',
  'Five more minutes, then we rest your eyes.'
]

const sharedIdle = [
  'Gentle check: slow blink twice.',
  'Drop your shoulders and unclench your jaw.',
  'Quick sip of water?',
  'Glance away from the monitor for a couple of seconds.',
  'Relax your brow — no squinting at the screen.'
]

const sharedRedirect = [
  'Still looking at the screen — glance at a far wall or window.',
  'Distance is what relaxes your focus muscles ({seconds}s left).',
  'Eyes off the display for a moment — look across the room.',
  'The countdown resumes as soon as you look away.'
]

const sharedBlink = [
  'Soft blink a couple of times — you’ve been locked in.',
  'Slow blink check: close your eyes gently for half a second.',
  'Dry-eye check: give yourself two easy blinks.'
]

export function defaultMessages(flavor: {
  alert?: string[]
  counting?: string[]
  happy?: string[]
  snooze?: string[]
  idle?: string[]
  redirect?: string[]
  blink?: string[]
} = {}): Record<MessageGroup, string[]> {
  return {
    alert: flavor.alert ?? sharedAlert,
    counting: flavor.counting ?? sharedCounting,
    happy: flavor.happy ?? sharedHappy,
    snooze: flavor.snooze ?? sharedSnooze,
    idle: flavor.idle ?? sharedIdle,
    redirect: flavor.redirect ?? sharedRedirect,
    blink: flavor.blink ?? sharedBlink
  }
}

/** Fallback pools for packs that predate newer message groups. */
export const DEFAULT_REDIRECT_MESSAGES = sharedRedirect
export const DEFAULT_BLINK_MESSAGES = sharedBlink

export function builtinAvatars(): AvatarPack[] {
  return [
    {
      id: 'cat',
      name: 'Mochi',
      builtin: true,
      states: {},
      fallback: null,
      motion: { idle: 'breathe', alert: 'bounce', counting: 'wiggle', happy: 'dance', sleeping: 'tilt' },
      messages: defaultMessages({
        alert: [
          'Mrrp — eyes up! Find something 20 feet away.',
          'Stretch and gaze out across the room for 20s.'
        ],
        counting: [
          'Look far away with Mochi · {seconds}s left.',
          'Soft distant gaze… {seconds}s to go.'
        ],
        happy: [
          'Purrfect. Smooth focus, happy eyes.',
          'Mochi approves — {streak} day streak!'
        ],
        snooze: [
          'Five-minute catnap! Back in a bit.',
          'Snoozed for 5m — Mochi is keeping watch.'
        ],
        idle: [
          'Slow-blink with Mochi.',
          'Shoulders down, whiskers relaxed.',
          'Quick glance away from the glare?'
        ],
        redirect: [
          'Eyes off the display — look past the monitor!',
          'Mochi sees you still reading. Far wall or window, please.'
        ],
        blink: [
          'Cat-style slow blink — twice, nice and easy.',
          'Mochi noticed few blinks. Give your eyes a soft blink!'
        ]
      })
    },
    {
      id: 'dog',
      name: 'Biscuit',
      builtin: true,
      states: {},
      fallback: null,
      motion: { idle: 'breathe', alert: 'bounce', counting: 'wiggle', happy: 'dance', sleeping: 'tilt' },
      messages: defaultMessages({
        alert: [
          'Heads up! Biscuit fetched you a 20-second eye break.',
          'Time to look out the window for 20 seconds!'
        ],
        counting: [
          'Keep gazing far away · {seconds}s left!',
          'Good focus off-screen — {seconds}s to go.'
        ],
        happy: [
          'Tail wags! Your eyes earned that rest.',
          'Break complete! Streak: {streak}.'
        ],
        snooze: [
          'Okay, 5 more minutes — Biscuit will bark gently later.',
          'Snoozed 5m. Remember to blink!'
        ],
        idle: [
          'Biscuit is guarding your focus.',
          'Sip some water and relax your shoulders.',
          'Give your eyes a quick blink!'
        ],
        redirect: [
          'Screen isn’t 20 feet away! Look across the room.',
          'Biscuit is waiting for you to look away from the monitor.'
        ],
        blink: [
          'Blink check! Two slow blinks for Biscuit.',
          'Your eyes look locked in — give them a quick blink.'
        ]
      })
    },
    {
      id: 'blob',
      name: 'Bloop',
      builtin: true,
      states: {},
      fallback: null,
      motion: { idle: 'breathe', alert: 'shake', counting: 'wiggle', happy: 'dance', sleeping: 'breathe' },
      messages: defaultMessages({
        alert: [
          'Bloop! Let’s rehydrate those eyes — look far away.',
          'Distance mode: 20 seconds off the screen.'
        ],
        counting: [
          'Floating in the distance · {seconds}s left.',
          'Easy breath, far-away view… {seconds}s.'
        ],
        happy: [
          'Refreshed and hydrated. Streak: {streak}!',
          'Bloop! Nice calm break.'
        ],
        snooze: [
          'Bloop will bubble back in 5 minutes.',
          'Snoozed 5m — keep blinking gently.'
        ],
        idle: [
          'Hydration check: take a sip of water.',
          'Soft eyes, loose shoulders.',
          'Blink slowly — Bloop can’t blink for you.'
        ],
        redirect: [
          'Look past the screen so your eyes can actually relax.',
          'Find a distant corner or window — {seconds}s to go.'
        ],
        blink: [
          'Moisture check! Two slow blinks.',
          'Bloop noticed dry-eye focus — blink a couple times.'
        ]
      })
    },
    {
      id: 'robot',
      name: 'Bolt',
      builtin: true,
      states: {},
      fallback: null,
      motion: { idle: 'breathe', alert: 'shake', counting: 'tilt', happy: 'dance', sleeping: 'tilt' },
      messages: defaultMessages({
        alert: [
          'Optics cooldown due — focus 20 ft away for 20 seconds.',
          'Scheduled 20-20-20 reset ready.'
        ],
        counting: [
          'Calibrating focal distance · {seconds}s remaining.',
          'Optics resting… {seconds}s to go.'
        ],
        happy: [
          'Visual buffer refreshed. Streak: {streak}.',
          'Cooldown complete. Back to peak clarity.'
        ],
        snooze: [
          'Timer deferred 5 minutes.',
          'Snoozed. Resuming alert in 5m.'
        ],
        idle: [
          'Bolt tip: blink fully to refresh tear film.',
          'Ergonomics check: unclench jaw, drop shoulders.',
          'Horizon glance recommended when you finish this thought.'
        ],
        redirect: [
          'Display still in focal range — redirect gaze to 20 ft.',
          'Countdown paused until eyes leave the monitor.'
        ],
        blink: [
          'Low blink cadence detected — execute two full blinks.',
          'Optical maintenance: blink slowly now.'
        ]
      })
    }
  ]
}
