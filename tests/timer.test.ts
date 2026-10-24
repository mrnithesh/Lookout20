import { describe, expect, it, beforeEach } from 'vitest'
import { TimerEngine, dateKey, type TimerConfig } from '../src/main/timer'
import type { Stats } from '../src/shared/types'

const MINUTE = 60_000
const SECOND = 1_000
const HAPPY = 9_000

const config = (overrides: Partial<TimerConfig> = {}): TimerConfig => ({
  workMs: 20 * MINUTE,
  breakMs: 20 * SECOND,
  happyMs: HAPPY,
  autoStartBreak: false,
  ...overrides
})

const stats = (): Stats => ({
  breaksToday: 0,
  breaksDate: '',
  streak: 0,
  lastBreakDate: null,
  totalBreaks: 0
})

const T0 = new Date(2026, 4, 17, 9, 0, 0).getTime()

describe('TimerEngine', () => {
  let s: Stats

  beforeEach(() => {
    s = stats()
  })

  it('starts working with a full interval', () => {
    const engine = new TimerEngine(config(), s, T0)
    const state = engine.snapshot(T0 + 5 * MINUTE)
    expect(state.phase).toBe('WORKING')
    expect(state.remainingMs).toBe(15 * MINUTE)
  })

  it('moves to ALERT exactly when the work timer expires', () => {
    const engine = new TimerEngine(config(), s, T0)
    expect(engine.tick(T0 + 20 * MINUTE - 1).events).toEqual([])
    expect(engine.getPhase()).toBe('WORKING')
    const result = engine.tick(T0 + 20 * MINUTE)
    expect(result.events).toContain('alert')
    expect(engine.getPhase()).toBe('ALERT')
  })

  it('auto-starts the countdown when configured', () => {
    const engine = new TimerEngine(config({ autoStartBreak: true }), s, T0)
    const result = engine.tick(T0 + 20 * MINUTE)
    expect(result.events).toEqual(['alert', 'break-start'])
    expect(engine.getPhase()).toBe('BREAK_COUNTDOWN')
    expect(engine.snapshot(T0 + 20 * MINUTE).remainingMs).toBe(20 * SECOND)
  })

  it('counts down and records a completed break, then returns to work', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.tick(T0 + 20 * MINUTE)
    engine.startBreak(T0 + 20 * MINUTE + 5 * SECOND)
    expect(engine.tick(T0 + 20 * MINUTE + 24 * SECOND).events).toEqual([])
    const completed = engine.tick(T0 + 20 * MINUTE + 25 * SECOND)
    expect(completed.events).toContain('break-complete')
    expect(engine.getPhase()).toBe('HAPPY')
    expect(s.breaksToday).toBe(1)
    expect(s.totalBreaks).toBe(1)
    expect(s.streak).toBe(1)

    const backToWork = engine.tick(T0 + 20 * MINUTE + 25 * SECOND + HAPPY)
    expect(backToWork.events).toContain('work-start')
    expect(engine.getPhase()).toBe('WORKING')
  })

  it('keeps countdown accuracy within one second across clock drift', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.startBreak(T0)
    for (let elapsed = 0; elapsed < 20_000; elapsed += 137) {
      engine.tick(T0 + elapsed)
      if (engine.getPhase() === 'BREAK_COUNTDOWN') {
        const remaining = engine.snapshot(T0 + elapsed).remainingMs
        expect(Math.abs(remaining - (20_000 - elapsed))).toBeLessThanOrEqual(1)
      }
    }
    const result = engine.tick(T0 + 20_000)
    expect(result.events).toContain('break-complete')
    expect(engine.getPhase()).toBe('HAPPY')
  })

  it('stays correct after the machine sleeps through several deadlines', () => {
    const engine = new TimerEngine(config(), s, T0)
    // Wake 3 hours later: the work interval has long expired.
    const result = engine.tick(T0 + 3 * 60 * MINUTE)
    expect(result.events).toContain('alert')
    expect(engine.getPhase()).toBe('ALERT')
    expect(engine.snapshot(T0 + 3 * 60 * MINUTE).remainingMs).toBe(0)
  })

  it('finishes an in-flight break after sleep and then returns to work', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.startBreak(T0)
    // No ticks for 10 minutes: the break is over, happy state is over too.
    const result = engine.tick(T0 + 10 * MINUTE)
    expect(result.events).toContain('break-complete')
    expect(result.events).toContain('work-start')
    expect(engine.getPhase()).toBe('WORKING')
    expect(s.breaksToday).toBe(1)
  })

  it('snoozes for 5 minutes and alerts again', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.tick(T0 + 20 * MINUTE)
    expect(engine.snooze(T0 + 20 * MINUTE, 5 * MINUTE)).toBe(true)
    expect(engine.getPhase()).toBe('SNOOZED')
    expect(engine.tick(T0 + 24 * MINUTE).events).toEqual([])
    const result = engine.tick(T0 + 25 * MINUTE)
    expect(result.events).toContain('alert')
    expect(engine.getPhase()).toBe('ALERT')
  })

  it('pauses and resumes without losing remaining time', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.tick(T0 + 5 * MINUTE)
    engine.pause(T0 + 5 * MINUTE)
    expect(engine.getPhase()).toBe('PAUSED')
    expect(engine.snapshot(T0 + 30 * MINUTE).remainingMs).toBe(15 * MINUTE)
    expect(engine.tick(T0 + 40 * MINUTE).events).toEqual([])
    engine.resume(T0 + 40 * MINUTE)
    expect(engine.getPhase()).toBe('WORKING')
    expect(engine.snapshot(T0 + 40 * MINUTE).remainingMs).toBe(15 * MINUTE)
    expect(engine.tick(T0 + 55 * MINUTE - 1).events).toEqual([])
    expect(engine.tick(T0 + 55 * MINUTE).events).toContain('alert')
  })

  it('skips an alert into a fresh work interval without counting a break', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.tick(T0 + 20 * MINUTE)
    expect(engine.skip(T0 + 20 * MINUTE + SECOND)).toBe(true)
    expect(engine.getPhase()).toBe('WORKING')
    expect(s.breaksToday).toBe(0)
    expect(engine.snapshot(T0 + 20 * MINUTE + SECOND).remainingMs).toBe(20 * MINUTE)
  })

  it('applies config changes immediately to the active phase', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.tick(T0 + 5 * MINUTE)
    engine.setConfig(config({ workMs: 30 * MINUTE }), T0 + 5 * MINUTE)
    expect(engine.snapshot(T0 + 5 * MINUTE).remainingMs).toBe(30 * MINUTE)
  })

  it('counts one break per day correctly and builds a streak', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.startBreak(T0)
    engine.tick(T0 + 20 * SECOND)
    expect(s.breaksToday).toBe(1)
    expect(s.breaksDate).toBe(dateKey(T0))

    const nextDay = T0 + 24 * 60 * MINUTE
    engine.startBreak(nextDay)
    engine.tick(nextDay + 20 * SECOND)
    expect(s.breaksToday).toBe(1)
    expect(s.breaksDate).toBe(dateKey(nextDay))
    expect(s.streak).toBe(2)

    const twoDaysLater = nextDay + 48 * 60 * MINUTE
    engine.startBreak(twoDaysLater)
    engine.tick(twoDaysLater + 20 * SECOND)
    expect(s.streak).toBe(1)
  })

  it('does not double count within the same day but increments the break counter', () => {
    const engine = new TimerEngine(config(), s, T0)
    engine.startBreak(T0)
    engine.tick(T0 + 20 * SECOND)
    engine.startBreak(T0 + 20 * SECOND + HAPPY)
    engine.tick(T0 + 20 * SECOND + HAPPY + 20 * SECOND)
    expect(s.breaksToday).toBe(2)
    expect(s.streak).toBe(1)
    expect(s.totalBreaks).toBe(2)
  })

  describe('holdBreak / endBreak (stay-on-screen freeze)', () => {
    it('pins the countdown while held, completes nothing, resumes on release', () => {
      const engine = new TimerEngine(config(), s, T0)
      engine.startBreak(T0)
      expect(engine.holdBreak(T0 + 5 * SECOND)).toBe(15 * SECOND)
      // The frozen value holds for any amount of wall time, no re-assertion.
      expect(engine.snapshot(T0 + 20 * SECOND).remainingMs).toBe(15 * SECOND)
      expect(engine.holdBreak(T0 + 20 * SECOND)).toBe(15 * SECOND)
      // A held countdown must not complete even past its original deadline.
      expect(engine.tick(T0 + 20 * SECOND).events).toEqual([])
      expect(engine.getPhase()).toBe('BREAK_COUNTDOWN')
      // Release: counting resumes exactly from the frozen value.
      expect(engine.resumeBreak(T0 + 20 * SECOND)).toBe(15 * SECOND)
      expect(engine.snapshot(T0 + 20.5 * SECOND).remainingMs).toBe(15 * SECOND - 500)
      const done = engine.tick(T0 + 35 * SECOND)
      expect(done.events).toContain('break-complete')
      expect(engine.getPhase()).toBe('HAPPY')
      expect(s.totalBreaks).toBe(1)
    })

    it('endBreak ends a held countdown immediately on the next tick', () => {
      const engine = new TimerEngine(config(), s, T0)
      engine.startBreak(T0)
      engine.tick(T0 + SECOND)
      expect(engine.holdBreak(T0 + SECOND)).toBe(19 * SECOND)
      expect(engine.endBreak(T0 + 10 * SECOND)).toBe(true)
      expect(engine.snapshot(T0 + 10 * SECOND).remainingMs).toBe(0)
      const done = engine.tick(T0 + 10 * SECOND)
      expect(done.events).toContain('break-complete')
      expect(engine.getPhase()).toBe('HAPPY')
      expect(s.totalBreaks).toBe(1)
      // Only meaningful during an active countdown.
      expect(engine.endBreak(T0 + 11 * SECOND)).toBe(false)
    })

    it('does nothing outside of a countdown', () => {
      const engine = new TimerEngine(config(), s, T0)
      expect(engine.holdBreak(T0)).toBeNull()
      expect(engine.endBreak(T0)).toBe(false)
      engine.startBreak(T0)
      const done = engine.tick(T0 + 25 * SECOND)
      expect(done.events).toContain('break-complete')
      expect(engine.holdBreak(T0 + HAPPY)).toBeNull()
    })
  })
})
