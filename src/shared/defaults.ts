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
  enabled: true,
  privacyAccepted: true,
  requireFaceForWork: true,
  awayThresholdSeconds: 20,
  verifyBreak: true,
  breakExtendSeconds: 20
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
  vision: { ...DEFAULT_VISION }
}

const sharedCounting = [
  '{seconds} seconds left. You got this!',
  'Look far away… {seconds} to go.',
  'Soothing those eyes. {seconds}s left.',
  '{seconds} seconds. Almost there!'
]

const sharedHappy = [
  'Nice! Your eyes say thanks.',
  'Break complete. Streak: {streak}!',
  'Ahh, that feels better.',
  'Eyes refreshed. Back to it!'
]

const sharedAlert = [
  'Eyes up! Look 20 feet away for 20 seconds.',
  'Time to rest those eyes. Look far away!',
  '20-20-20 time! Find something distant.',
  'Your eyes need a tiny vacation.'
]

const sharedSnooze = [
  'Okay, {name} will nudge you in 5 minutes.',
  'Snoozed! Don’t forget those eyes.',
  'Five more minutes. Then we rest, deal?'
]

const sharedIdle = [
  'Don’t forget to blink!',
  'Sitting comfortably? Relax your shoulders.',
  'Hydration check: sip of water?',
  'Look away from the screen for a second.',
  'Posture check! Feet flat, shoulders down.'
]

export function defaultMessages(flavor: {
  alert?: string[]
  counting?: string[]
  happy?: string[]
  snooze?: string[]
  idle?: string[]
} = {}): Record<MessageGroup, string[]> {
  return {
    alert: flavor.alert ?? sharedAlert,
    counting: flavor.counting ?? sharedCounting,
    happy: flavor.happy ?? sharedHappy,
    snooze: flavor.snooze ?? sharedSnooze,
    idle: flavor.idle ?? sharedIdle
  }
}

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
        alert: ['Mochi says: eyes up! Look far away.', 'Mrrp! 20 seconds of distance, please.'],
        counting: ['{seconds} seconds. Mochi is watching your eyes relax.', 'Almost there… {seconds}!'],
        happy: ['Purrfect. That’s one happy pair of eyes.', 'Mochi approves. Streak: {streak}!'],
        idle: ['Mochi is dreaming of laser pointers.', 'Blink blink. Don’t forget to blink!']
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
        alert: ['Woof! Look 20 feet away for 20 seconds!', 'Biscuit fetched you a break. Eyes up!'],
        counting: ['{seconds} seconds left. Good human!', 'Keep looking far away… {seconds}!'],
        happy: ['Tail wag! Your eyes are happy.', 'Break done. Streak: {streak}. Treat time?'],
        idle: ['Biscuit is guarding your screen.', 'Walkies for your eyes soon!']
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
        alert: ['Bloop! Your eyes are drying out. Look far away!', 'Blip bloop. Distance mode, 20 seconds!'],
        counting: ['{seconds} seconds of far-away gazing.', 'Bloop is counting… {seconds}!'],
        happy: ['Bloop! Rehydrated eyes. Nice work.', 'Squishy happy blob. Streak: {streak}!'],
        idle: ['Bloop just vibes here.', 'Blink! Bloop can’t do it for you.']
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
        alert: ['SYSTEM ALERT: Eye maintenance required. Look 20 ft away.', 'Optics overheating. Begin 20 second cooldown.'],
        counting: ['Cooldown {seconds}s remaining…', '{seconds} seconds. Optical sensors recovering.'],
        happy: ['Optics optimized. Efficiency +1.', 'Maintenance complete. Streak: {streak}.'],
        idle: ['Bolt is monitoring your blink rate.', 'Beep. Remember to blink, human.']
      })
    }
  ]
}
