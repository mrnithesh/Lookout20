import type {
  Settings,
  TimerEvent,
  TimerSnapshot,
  TimerTickResult,
  Phase,
  Stats
} from '../shared/types'

export interface TimerConfig {
  workMs: number
  breakMs: number
  happyMs: number
  autoStartBreak: boolean
}

export function dateKey(now: number): string {
  const d = new Date(now)
  const y = d.getFullYear()
  const m = `${d.getMonth() + 1}`.padStart(2, '0')
  const day = `${d.getDate()}`.padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Timestamp-driven 20-20-20 state machine.
 *
 * The engine never counts interval ticks. Every deadline is an absolute epoch
 * timestamp, so a suspended/sleeping machine wakes up in the correct phase.
 * It has no Electron dependencies and is unit tested directly.
 */
export class TimerEngine {
  private phase: Phase = 'WORKING'
  private workEndsAt = 0
  private breakEndsAt = 0
  /** Non-null while a break countdown is held (stay-on-screen freeze). */
  private breakHeld: number | null = null
  private happyEndsAt = 0
  private snoozeEndsAt = 0
  private pausedFrom: Phase | null = null
  private pausedRemaining = 0

  constructor(
    private config: TimerConfig,
    private readonly stats: Stats,
    now: number
  ) {
    // A fresh day starts at zero even before the first completed break.
    const today = dateKey(now)
    if (this.stats.breaksDate !== today) {
      this.stats.breaksDate = today
      this.stats.breaksToday = 0
    }
    this.startWork(now)
  }

  getPhase(): Phase {
    return this.phase
  }

  getConfig(): TimerConfig {
    return { ...this.config }
  }

  tick(now: number): TimerTickResult {
    const events: TimerEvent[] = []
    let changed = false

    // A single tick may cross several deadlines after the machine sleeps.
    for (let guard = 0; guard < 8; guard++) {
      const before = this.phase

      if (this.phase === 'WORKING' && now >= this.workEndsAt) {
        this.phase = 'ALERT'
        events.push('alert')
        if (this.config.autoStartBreak) {
          this.beginBreak(now)
          events.push('break-start')
        }
      } else if (this.phase === 'BREAK_COUNTDOWN' && now >= this.breakEndsAt) {
        // A held countdown never completes; the hold owns this phase.
        if (this.breakHeld !== null) break
        this.completeBreak(now)
        this.phase = 'HAPPY'
        // Base the celebration on when the break actually ended so a machine
        // that slept through it catches up to working immediately.
        this.happyEndsAt = this.breakEndsAt + this.config.happyMs
        events.push('break-complete')
      } else if (this.phase === 'HAPPY' && now >= this.happyEndsAt) {
        this.startWork(now)
        events.push('work-start')
      } else if (this.phase === 'SNOOZED' && now >= this.snoozeEndsAt) {
        this.phase = 'ALERT'
        events.push('alert')
        events.push('snooze-ended')
      } else {
        break
      }

      if (this.phase === before) break
      changed = true
    }

    return { events, changed }
  }

  /** Jump straight into the 20 second countdown. */
  startBreak(now: number): void {
    this.pausedFrom = null
    this.beginBreak(now)
  }

  /** Snooze the current alert (or interrupt a countdown) for a few minutes. */
  snooze(now: number, ms: number): boolean {
    if (this.phase !== 'ALERT' && this.phase !== 'BREAK_COUNTDOWN' && this.phase !== 'SNOOZED') {
      return false
    }
    this.pausedFrom = null
    this.breakHeld = null
    this.phase = 'SNOOZED'
    this.snoozeEndsAt = now + ms
    return true
  }

  /** Give up on this break/alert and return to a fresh work interval. */
  skip(now: number): boolean {
    if (this.phase === 'WORKING') return false
    this.pausedFrom = null
    this.breakHeld = null
    this.startWork(now)
    return true
  }

  pause(now: number): boolean {
    if (this.phase === 'PAUSED') return false
    this.pausedRemaining = this.remaining(now)
    this.pausedFrom = this.phase
    this.breakHeld = null
    this.phase = 'PAUSED'
    return true
  }

  resume(now: number): boolean {
    if (this.phase !== 'PAUSED') return false
    const from = this.pausedFrom ?? 'WORKING'
    this.phase = from
    this.pausedFrom = null
    const at = now + this.pausedRemaining
    if (from === 'WORKING') this.workEndsAt = at
    else if (from === 'BREAK_COUNTDOWN') this.breakEndsAt = at
    else if (from === 'HAPPY') this.happyEndsAt = at
    else if (from === 'SNOOZED') this.snoozeEndsAt = at
    // ALERT has no deadline: it waits for the user.
    return true
  }

  /**
   * Freeze the current break countdown where it stands: the remaining time is
   * pinned and ticking stops counting (including completion) until
   * `resumeBreak` releases it or `endBreak` finishes the break. Returns the
   * held remaining time, or null when there is no countdown.
   */
  holdBreak(now: number): number | null {
    if (this.phase !== 'BREAK_COUNTDOWN') return null
    if (this.breakHeld === null) {
      this.breakHeld = Math.max(0, this.breakEndsAt - now)
    }
    return this.breakHeld
  }

  /**
   * Release a stay-on-screen hold: the countdown resumes counting down from
   * the frozen value. Returns the held remaining time, or null when nothing
   * was held.
   */
  resumeBreak(now: number): number | null {
    if (this.phase !== 'BREAK_COUNTDOWN' || this.breakHeld === null) return null
    const held = this.breakHeld
    this.breakHeld = null
    this.breakEndsAt = now + held
    return held
  }

  /**
   * Force the current break to finish on the next tick (the stay-on-screen
   * hold budget ran out). Ticking afterwards completes the break normally,
   * including its events and stats.
   */
  endBreak(now: number): boolean {
    if (this.phase !== 'BREAK_COUNTDOWN') return false
    this.breakHeld = null
    this.breakEndsAt = Math.min(this.breakEndsAt, now)
    return true
  }

  setConfig(next: TimerConfig, now: number): void {
    const prev = this.config
    this.config = next
    if (prev.workMs !== next.workMs && this.phase === 'WORKING') {
      this.workEndsAt = now + next.workMs
    }
    if (prev.breakMs !== next.breakMs && this.phase === 'BREAK_COUNTDOWN') {
      this.breakHeld = null
      this.breakEndsAt = now + next.breakMs
    }
  }

  reset(now: number): void {
    this.pausedFrom = null
    this.startWork(now)
  }

  snapshot(now: number): TimerSnapshot {
    return {
      phase: this.phase,
      pausedFrom: this.pausedFrom,
      remainingMs: this.remaining(now),
      workMs: this.config.workMs,
      breakMs: this.config.breakMs,
      happyMs: this.config.happyMs,
      streak: this.stats.streak,
      breaksToday: this.stats.breaksToday,
      totalBreaks: this.stats.totalBreaks
    }
  }

  private remaining(now: number): number {
    switch (this.phase) {
      case 'WORKING':
        return Math.max(0, this.workEndsAt - now)
      case 'BREAK_COUNTDOWN':
        return Math.max(0, this.breakHeld ?? this.breakEndsAt - now)
      case 'HAPPY':
        return Math.max(0, this.happyEndsAt - now)
      case 'SNOOZED':
        return Math.max(0, this.snoozeEndsAt - now)
      case 'PAUSED':
        return Math.max(0, this.pausedRemaining)
      case 'ALERT':
      default:
        return 0
    }
  }

  private beginBreak(now: number): void {
    this.phase = 'BREAK_COUNTDOWN'
    this.breakHeld = null
    this.breakEndsAt = now + this.config.breakMs
  }

  private startWork(now: number): void {
    this.phase = 'WORKING'
    this.workEndsAt = now + this.config.workMs
  }

  private completeBreak(now: number): void {
    const today = dateKey(now)
    if (this.stats.breaksDate !== today) {
      this.stats.breaksDate = today
      this.stats.breaksToday = 0
    }
    this.stats.breaksToday += 1
    this.stats.totalBreaks += 1

    if (this.stats.lastBreakDate !== today) {
      const yesterday = dateKey(now - 24 * 60 * 60 * 1000)
      this.stats.streak = this.stats.lastBreakDate === yesterday ? this.stats.streak + 1 : 1
      this.stats.lastBreakDate = today
    }
  }
}

export function configFromSettings(settings: Pick<Settings, 'workMinutes' | 'breakSeconds' | 'autoStartBreak'>, happyMs: number): TimerConfig {
  return {
    workMs: Math.max(1, settings.workMinutes) * 60 * 1000,
    breakMs: Math.max(1, settings.breakSeconds) * 1000,
    happyMs,
    autoStartBreak: settings.autoStartBreak
  }
}
