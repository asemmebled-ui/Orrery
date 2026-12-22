import { z } from 'zod'
export const focusSettings = z.object({ focus: z.number().int().min(1).max(180), short: z.number().int().min(1).max(60), long: z.number().int().min(1).max(120), rounds: z.number().int().min(2).max(12), auto: z.boolean(), sound: z.boolean() })
export type FocusSettings = z.infer<typeof focusSettings>
export const FIRST: FocusSettings = { focus: 25, short: 5, long: 15, rounds: 4, auto: false, sound: true }
export type Phase = 'focus' | 'short' | 'long'
export interface Focus {
  mode: 'pomodoro' | 'stopwatch'
  settings: FocusSettings
  phase: Phase
  /** Focus stretches finished in this set. */
  done: number
  /** When the running clock reaches zero, or null while it stands still. */
  ends: number | null
  /** What is left while it stands still. */
  left: number
  /** Stopwatch: when this stretch began, and what came before. */
  since: number | null
  banked: number
  laps: number[]
  today: { day: string; count: number; minutes: number }
}
export const NAMES: Record<Phase, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' }
const lengthOf = (s: FocusSettings, p: Phase): number => s[p] * 60_000
export const dayOf = (now: number): string => { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` }
export const fresh = (settings: FocusSettings = FIRST): Focus => ({ mode: 'pomodoro', settings, phase: 'focus', done: 0, ends: null, left: lengthOf(settings, 'focus'), since: null, banked: 0, laps: [], today: { day: '', count: 0, minutes: 0 } })
export const leftOf = (f: Focus, now: number): number => Math.max(0, f.ends === null ? f.left : f.ends - now)
export const elapsedOf = (f: Focus, now: number): number => f.banked + (f.since === null ? 0 : Math.max(0, now - f.since))
export const isRunning = (f: Focus): boolean => (f.mode === 'pomodoro' ? f.ends !== null : f.since !== null)

export const focusAction = z.discriminatedUnion('do', [
  z.object({ do: z.literal('toggle') }), z.object({ do: z.literal('skip') }), z.object({ do: z.literal('reset') }), z.object({ do: z.literal('lap') }),
  z.object({ do: z.literal('mode'), mode: z.enum(['pomodoro', 'stopwatch']) }), z.object({ do: z.literal('settings'), settings: focusSettings }), z.object({ do: z.literal('mini'), open: z.boolean() }), z.object({ do: z.literal('main') })
])
export type FocusAction = z.infer<typeof focusAction>

const next = (f: Focus): Focus => {
  const done = f.phase === 'focus' ? f.done + 1 : f.phase === 'long' ? 0 : f.done
  const phase: Phase = f.phase !== 'focus' ? 'focus' : done >= f.settings.rounds ? 'long' : 'short'
  return { ...f, done, phase, ends: null, left: lengthOf(f.settings, phase) }
}
/** Moves on when a stretch is over. Counted from when it really ended, so a sleeping PC loses nothing. */
export function tick(f: Focus, now: number): { state: Focus; finished: Phase | null } {
  if (f.mode !== 'pomodoro' || f.ends === null || now < f.ends) return { state: f, finished: null }
  const day = dayOf(f.ends)
  const today = f.today.day === day ? f.today : { day, count: 0, minutes: 0 }
  const counted = f.phase === 'focus' ? { ...today, count: today.count + 1, minutes: today.minutes + f.settings.focus } : today
  const n = { ...next(f), today: counted }
  return { state: f.settings.auto ? { ...n, ends: now + n.left } : n, finished: f.phase }
}
export function act(f: Focus, a: FocusAction, now: number): Focus {
  switch (a.do) {
    case 'toggle':
      if (f.mode === 'stopwatch') return f.since === null ? { ...f, since: now } : { ...f, since: null, banked: elapsedOf(f, now) }
      return f.ends === null ? { ...f, ends: now + (f.left || lengthOf(f.settings, f.phase)) } : { ...f, ends: null, left: leftOf(f, now) }
    // A skipped stretch is not a finished one, so it is not counted for the day.
    case 'skip': { const n = next(f); return f.ends !== null && f.settings.auto ? { ...n, ends: now + n.left } : n }
    case 'reset': return f.mode === 'stopwatch' ? { ...f, since: null, banked: 0, laps: [] } : { ...f, phase: 'focus', done: 0, ends: null, left: lengthOf(f.settings, 'focus') }
    case 'lap': return f.mode === 'stopwatch' && f.since !== null ? { ...f, laps: [...f.laps, elapsedOf(f, now)].slice(-200) } : f
    case 'mode': return { ...f, mode: a.mode }
    case 'settings': { const changed = a.settings[f.phase] !== f.settings[f.phase]; return { ...f, settings: a.settings, ...(changed && f.ends === null ? { left: lengthOf(a.settings, f.phase) } : {}) } }
    default: return f
  }
}
export const clock = (ms: number, up = false): string => { const s = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000); const h = Math.floor(s / 3600); const two = (n: number): string => String(n).padStart(2, '0'); return `${h ? `${h}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${two(s % 60)}` }
