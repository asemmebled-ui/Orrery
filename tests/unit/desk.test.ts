import { mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, clock, dayOf, elapsedOf, FIRST, fresh, leftOf, tick, type Focus, type FocusAction } from '../../src/shared/focus'
import { ClipHistory } from '../../src/main/clips'
import { Notes } from '../../src/main/notes'
import { blockSize, boxOf, isReal } from '../../src/tools/screenshot/marks'

let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'orrery desk 机 ')) })
afterEach(() => rm(dir, { recursive: true, force: true }))
const M = 60_000

describe('focus timer', () => {
  const T = new Date(2026, 11, 22, 10, 0).getTime()
  const run = (f: Focus, ...steps: [FocusAction | 'tick', number][]): Focus => steps.reduce((s, [a, at]) => (a === 'tick' ? tick(s, T + at).state : act(s, a, T + at)), f)
  it('goes through a whole set, with a long break at the end', () => {
    let [f, at] = [fresh(), 0]
    const seen: string[] = []
    for (let i = 0; i < 9; i++) { seen.push(`${f.phase}${f.done}`); f = run(f, [{ do: 'toggle' }, at]); at += f.settings[f.phase] * M; f = run(f, ['tick', at - 1]); expect(f.ends).not.toBeNull(); f = run(f, ['tick', at]) }
    expect(seen).toEqual(['focus0', 'short1', 'focus1', 'short2', 'focus2', 'short3', 'focus3', 'long4', 'focus0'])
    expect(f.today).toEqual({ day: dayOf(T), count: 5, minutes: 125 })
  })
  it('pauses without losing time, and does not count what is skipped', () => {
    let f = run(fresh(), [{ do: 'toggle' }, 0], [{ do: 'toggle' }, 10 * M])
    expect(leftOf(f, T + 99 * M)).toBe(15 * M)
    f = run(f, [{ do: 'toggle' }, 60 * M])
    expect(leftOf(f, T + 61 * M)).toBe(14 * M)
    f = run(f, [{ do: 'skip' }, 62 * M])
    expect([f.phase, f.ends, f.today.count]).toEqual(['short', null, 0])
    expect(run(f, [{ do: 'reset' }, 63 * M])).toMatchObject({ phase: 'focus', done: 0, left: 25 * M })
  })
  it('wakes from sleep in the right place, and counts for the day it ended', () => {
    const late = new Date(2026, 11, 22, 23, 50).getTime() - T
    const { state, finished } = tick(run(fresh({ ...FIRST, auto: true }), [{ do: 'toggle' }, late]), T + late + 5 * 60 * M)
    expect(finished).toBe('focus')
    expect(state.today.day).toBe('2026-12-23')
    // The break begins now, not hours ago while the PC slept.
    expect(leftOf(state, T + late + 5 * 60 * M)).toBe(5 * M)
  })
  it('changes lengths at once when standing still, and leaves a running one alone', () => {
    const longer = { ...FIRST, focus: 50 }
    expect(run(fresh(), [{ do: 'settings', settings: longer }, 0]).left).toBe(50 * M)
    expect(leftOf(run(fresh(), [{ do: 'toggle' }, 0], [{ do: 'settings', settings: longer }, M]), T + M)).toBe(24 * M)
  })
  it('runs a stopwatch with laps', () => {
    const f = run(fresh(), [{ do: 'mode', mode: 'stopwatch' }, 0], [{ do: 'toggle' }, 0], [{ do: 'lap' }, 5000], [{ do: 'toggle' }, 8000], [{ do: 'lap' }, 9000], [{ do: 'toggle' }, 20_000], [{ do: 'lap' }, 21_500])
    expect(f.laps).toEqual([5000, 9500])
    expect(elapsedOf(f, T + 22_000)).toBe(10_000)
    expect([clock(0), clock(1), clock(59_001), clock(25 * M), clock(3_661_000, true), clock(999, true)]).toEqual(['0:00', '0:01', '1:00', '25:00', '1:01:01', '0:00'])
  })
})

describe('clipboard history', () => {
  let now: { text: string } | 'private' | null = null
  const make = () => { const c = new ClipHistory({ file: join(dir, 'clips.bin'), read: () => Promise.resolve(now), lock: (t) => Buffer.from(t).map((b) => b ^ 90) as Buffer, unlock: (b) => Buffer.from(b.map((x) => x ^ 90)).toString(), onChange: () => {} }); return c }
  const copy = async (c: ClipHistory, v: typeof now): Promise<void> => { now = v; await c.look() }
  const texts = (c: ClipHistory): string[] => c.view().list.map((x) => x.text)
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); now = null })
  afterEach(() => vi.useRealTimers())
  it('does nothing until it is turned on, and leaves out what was already there', async () => {
    const c = make()
    await copy(c, { text: 'before' })
    expect(texts(c)).toEqual([])
    await c.start()
    await c.look()
    expect(texts(c)).toEqual([])
    await copy(c, { text: 'after' })
    expect(texts(c)).toEqual(['after'])
    c.stop()
    await copy(c, { text: 'off again' })
    expect(texts(c)).toEqual(['after'])
  })
  it('passes over private things, counts them once, and never writes them down', async () => {
    const c = make()
    await c.start()
    await copy(c, { text: 'fine' })
    await copy(c, 'private')
    await c.look()
    await copy(c, { text: 'fine too' })
    await copy(c, 'private')
    expect([texts(c), c.view().skipped]).toEqual([['fine too', 'fine'], 2])
    await c.settled()
    expect(readFileSync(join(dir, 'clips.bin')).includes('fine')).toBe(false)
    c.stop()
  })
  it('forgets nothing pinned, keeps 300 others, and moves repeats to the front', async () => {
    const c = make()
    await c.start()
    await copy(c, { text: 'keep me' })
    c.pin(c.view().list[0]!.id, true)
    for (let i = 0; i < 305; i++) await copy(c, { text: `n${i}` })
    expect(c.view().list).toHaveLength(301)
    expect([texts(c)[0], texts(c).includes('n4'), texts(c).includes('n5'), texts(c).at(-1)]).toEqual(['n304', false, true, 'keep me'])
    await copy(c, { text: 'n100' })
    expect([texts(c)[0], c.view().list.length]).toEqual(['n100', 301])
    c.clear(false)
    expect(texts(c)).toEqual(['keep me'])
    const again = make()
    await c.settled()
    await again.load()
    expect(texts(again)).toEqual(['keep me'])
    c.clear(true)
    await c.settled()
    expect(existsSync(join(dir, 'clips.bin'))).toBe(false)
    c.stop()
  })
  it('remembers nothing while paused, not even afterwards, and does not record its own copies', async () => {
    const c = make()
    await c.start()
    await copy(c, { text: 'a' })
    await c.pause(true)
    await copy(c, { text: 'secret' })
    await c.pause(false)
    await c.look()
    expect(texts(c)).toEqual(['a'])
    await copy(c, { text: 'b' })
    now = { text: c.copied(c.view().list[1]!.id)! }
    await c.look()
    expect(texts(c)).toEqual(['b', 'a'])
    await copy(c, { text: '   ' })
    await copy(c, { text: 'x'.repeat(200_001) })
    expect(texts(c)).toEqual(['b', 'a'])
    c.stop()
  })
})

it('keeps notes whole when saves come in a burst', async () => {
  const n = new Notes(join(dir, 'notes'))
  const id = '123e4567-e89b-42d3-a456-426614174000'
  await Promise.all(Array.from({ length: 40 }, (_, i) => n.save(id, `version ${i} 港`)))
  expect(await n.list()).toMatchObject([{ id, text: 'version 39 港' }])
})
it('knows a real mark from a slip, and blurs in large blocks', () => {
  const m = (tool: 'box' | 'arrow' | 'text' | 'pen', ...p: [number, number][]) => ({ id: 1, tool, colour: '#ff0000', width: 4, points: p.map(([x, y]) => ({ x, y })) })
  expect([isReal(m('box', [9, 9], [10, 10])), isReal(m('box', [50, 40], [10, 10])), isReal(m('arrow', [0, 0], [3, 3])), isReal(m('text', [0, 0])), isReal({ ...m('text', [0, 0]), text: 'hi' })]).toEqual([false, true, false, false, true])
  expect(boxOf(m('box', [50, 40], [10, 10]))).toEqual({ x: 10, y: 10, w: 40, h: 30 })
  expect([blockSize(20), blockSize(200)]).toEqual([14, 50])
})
