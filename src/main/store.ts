import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '../shared/types'
import { DEFAULT_SETTINGS } from '../shared/defaults'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function sanitizeSettings(raw: unknown): Settings {
  const value = isRecord(raw) ? raw : {}
  const statsRaw = isRecord(value.stats) ? value.stats : {}
  const messagesRaw = isRecord(value.messagesByAvatar) ? value.messagesByAvatar : {}
  const positionRaw = isRecord(value.petPosition) ? value.petPosition : null
  const visionRaw = isRecord(value.vision) ? value.vision : {}

  const messagesByAvatar: Settings['messagesByAvatar'] = {}
  for (const [avatarId, groups] of Object.entries(messagesRaw)) {
    if (!isRecord(groups)) continue
    const clean: Settings['messagesByAvatar'][string] = {}
    for (const [group, lines] of Object.entries(groups)) {
      if (!Array.isArray(lines)) continue
      const texts = lines.filter((line): line is string => typeof line === 'string')
      if (texts.length > 0) clean[group as keyof typeof clean] = texts.slice(0, 50)
    }
    messagesByAvatar[avatarId] = clean
  }

  const vision = {
    enabled: typeof visionRaw.enabled === 'boolean' ? visionRaw.enabled : DEFAULT_SETTINGS.vision.enabled,
    privacyAccepted:
      typeof visionRaw.privacyAccepted === 'boolean'
        ? visionRaw.privacyAccepted
        : DEFAULT_SETTINGS.vision.privacyAccepted,
    requireFaceForWork:
      typeof visionRaw.requireFaceForWork === 'boolean'
        ? visionRaw.requireFaceForWork
        : DEFAULT_SETTINGS.vision.requireFaceForWork,
    awayThresholdSeconds: clamp(
      Number(visionRaw.awayThresholdSeconds),
      5,
      300,
      DEFAULT_SETTINGS.vision.awayThresholdSeconds
    ),
    verifyBreak:
      typeof visionRaw.verifyBreak === 'boolean' ? visionRaw.verifyBreak : DEFAULT_SETTINGS.vision.verifyBreak,
    nudgeDuringBreak:
      typeof visionRaw.nudgeDuringBreak === 'boolean'
        ? visionRaw.nudgeDuringBreak
        : DEFAULT_SETTINGS.vision.nudgeDuringBreak,
    blinkReminder:
      typeof visionRaw.blinkReminder === 'boolean'
        ? visionRaw.blinkReminder
        : DEFAULT_SETTINGS.vision.blinkReminder,
    minBlinksPerMinute: clamp(
      Number(visionRaw.minBlinksPerMinute),
      2,
      30,
      DEFAULT_SETTINGS.vision.minBlinksPerMinute
    ),
    breakExtendSeconds: clamp(
      Number(visionRaw.breakExtendSeconds),
      5,
      120,
      DEFAULT_SETTINGS.vision.breakExtendSeconds
    ),
    batterySave:
      typeof visionRaw.batterySave === 'boolean' ? visionRaw.batterySave : DEFAULT_SETTINGS.vision.batterySave,
    yawOffset: clamp(Number(visionRaw.yawOffset), -45, 45, DEFAULT_SETTINGS.vision.yawOffset),
    pitchOffset: clamp(Number(visionRaw.pitchOffset), -45, 45, DEFAULT_SETTINGS.vision.pitchOffset)
  }

  return {
    workMinutes: clamp(Number(value.workMinutes), 1, 180, DEFAULT_SETTINGS.workMinutes),
    breakSeconds: clamp(Number(value.breakSeconds), 5, 300, DEFAULT_SETTINGS.breakSeconds),
    autoStartBreak:
      typeof value.autoStartBreak === 'boolean' ? value.autoStartBreak : DEFAULT_SETTINGS.autoStartBreak,
    soundEnabled:
      typeof value.soundEnabled === 'boolean' ? value.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    volume: clamp(Number(value.volume), 0, 1, DEFAULT_SETTINGS.volume),
    avatarId: typeof value.avatarId === 'string' && value.avatarId ? value.avatarId : DEFAULT_SETTINGS.avatarId,
    corner:
      value.corner === 'top-left' ||
      value.corner === 'top-right' ||
      value.corner === 'bottom-left' ||
      value.corner === 'bottom-right'
        ? value.corner
        : DEFAULT_SETTINGS.corner,
    launchAtStartup:
      typeof value.launchAtStartup === 'boolean'
        ? value.launchAtStartup
        : DEFAULT_SETTINGS.launchAtStartup,
    messagesByAvatar,
    petPosition:
      positionRaw && Number.isFinite(positionRaw.x) && Number.isFinite(positionRaw.y)
        ? { x: Number(positionRaw.x), y: Number(positionRaw.y) }
        : null,
    stats: {
      breaksToday: clamp(Number(statsRaw.breaksToday), 0, Number.MAX_SAFE_INTEGER, 0),
      breaksDate: typeof statsRaw.breaksDate === 'string' ? statsRaw.breaksDate : '',
      streak: clamp(Number(statsRaw.streak), 0, Number.MAX_SAFE_INTEGER, 0),
      lastBreakDate: typeof statsRaw.lastBreakDate === 'string' ? statsRaw.lastBreakDate : null,
      totalBreaks: clamp(Number(statsRaw.totalBreaks), 0, Number.MAX_SAFE_INTEGER, 0)
    },
    vision,
    onboardingCompleted:
      typeof value.onboardingCompleted === 'boolean'
        ? value.onboardingCompleted
        : Number(statsRaw.totalBreaks) > 0
  }
}

/**
 * Small JSON settings store in the OS app-data folder.
 *
 * Writes are debounced and atomic (temp file + rename) so a crash mid-write
 * cannot corrupt the user's settings.
 */
export class SettingsStore {
  readonly filePath: string
  private data: Settings
  private saveTimer: NodeJS.Timeout | null = null

  constructor(private readonly dir: string) {
    this.filePath = path.join(dir, 'settings.json')
    fs.mkdirSync(dir, { recursive: true })
    this.data = this.load()
  }

  get settings(): Settings {
    return this.data
  }

  update(patch: Partial<Settings>): Settings {
    const previousStats = this.data.stats
    const next = sanitizeSettings({ ...this.data, ...patch })
    // Preserve the stats object identity: the timer engine mutates it in place
    // and the store persists those mutations.
    Object.assign(previousStats, next.stats)
    next.stats = previousStats
    this.data = next
    this.scheduleSave()
    return this.data
  }

  /** Used by the timer engine when it mutates nested stats in place. */
  touch(): void {
    this.scheduleSave()
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.writeNow()
  }

  private load(): Settings {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown
      return sanitizeSettings(raw)
    } catch {
      return sanitizeSettings(DEFAULT_SETTINGS)
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.writeNow()
    }, 250)
  }

  private writeNow(): void {
    try {
      const tmp = `${this.filePath}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8')
      fs.renameSync(tmp, this.filePath)
    } catch (error) {
      console.error('Failed to save settings', error)
    }
  }
}
