import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { History, holdsSecret } from '../../src/main/history'
import type { JobView } from '../../src/shared/ipc'
import type { ToolManifest } from '../../src/shared/manifest'

let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'orrery past 履歴 ')) })
afterEach(() => rm(dir, { recursive: true, force: true }))
const tools = [{ id: 'open' }, { id: 'quiet', history: false }] as ToolManifest[]
const job = (id: string, more: Partial<JobView> = {}): JobView => ({ id, toolId: 'open', title: `Job ${id}`, status: 'done', progress: 1, note: '', inputs: ['C:\\a.png'], outputs: [], data: null, warnings: [], error: null, createdAt: 1, finishedAt: 2, ...more })
const make = (on = true) => new History(join(dir, 'history.json'), tools, () => on, () => {})

it('keeps finished jobs across a restart, once each, newest first', () => {
  const h = make()
  h.record(job('1', { status: 'running', finishedAt: null }), {})
  h.record(job('1'), { width: 5 })
  h.record(job('1'), { width: 5 })
  h.record(job('2', { status: 'failed' }), {})
  expect(make().view().map((p) => [p.id, p.options])).toEqual([['2', {}], ['1', { width: 5 }]])
  expect(make().view(['2']).map((p) => p.id)).toEqual(['1'])
})
it('never writes a password, private text or a quiet tool to disk', () => {
  const h = make()
  h.record(job('a'), { deep: [{ Password: 'hunter2' }] })
  h.record(job('b', { toolId: 'quiet', title: 'my diary' }), { text: 'dear diary' })
  h.record(job('c'), { text: 'x'.repeat(30_000) })
  h.record(job('d'), { password: '', width: 1 })
  h.record(job('e'), { update: true })
  expect(h.view().map((p) => [p.id, p.options])).toEqual([['d', { password: '', width: 1 }], ['c', null], ['a', null]])
  expect(readFileSync(join(dir, 'history.json'), 'utf8')).not.toMatch(/hunter2|diary|xxxx/)
  expect([holdsSecret({ a: { ownerPassword: 'x' } }), holdsSecret({ token: 'x' }), holdsSecret({ compass: 5, passes: 2 })]).toEqual([true, true, false])
})
it('can be off, cleared, limited, and survives a damaged file', () => {
  const off = make(false)
  off.record(job('1'), {})
  expect([off.view(), existsSync(join(dir, 'history.json'))]).toEqual([[], false])
  const h = make()
  for (let i = 0; i < 130; i++) h.record(job(String(i)), {})
  expect(h.view()).toHaveLength(120)
  h.clear()
  expect(existsSync(join(dir, 'history.json'))).toBe(false)
  writeFileSync(join(dir, 'history.json'), '{oops')
  expect(make().view()).toEqual([])
})
