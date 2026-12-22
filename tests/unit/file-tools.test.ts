import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync, linkSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isGuarded, isUnsafeToSort } from '../../src/shared/guard'
import renamer from '../../src/tools/bulk-renamer/backend'
import { finder, nameProblem, PLAIN, rename, type Item } from '../../src/tools/bulk-renamer/rules'
import map from '../../src/tools/disk-map/backend'
import { find, treemap, type Node } from '../../src/tools/disk-map/tree'
import duplicates from '../../src/tools/duplicate-finder/backend'
import { keeper, type Findings } from '../../src/tools/duplicate-finder/types'
import organiser from '../../src/tools/folder-organiser/backend'
import { folderFor, freeName, leaveAlone } from '../../src/tools/folder-organiser/sort'
import { ask, runIn } from './helpers'

let top = ''
let box = ''
/** Every file below the working folder with what it holds, so a change anywhere shows. */
const everything = (dir = box): Record<string, string> => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = join(e.parentPath, e.name); return [relative(dir, p), readFileSync(p, 'utf8')] as const }).sort())
const put = (name: string, text = name): string => { const p = join(box, name); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, text); return p }
const go = (backend: unknown, files: string[], options: object, signal?: AbortSignal, watch?: Parameters<typeof runIn>[6]) => runIn(join(top, 'app'), backend as typeof renamer, files, options, 'out', signal, watch)
const query = (backend: unknown, name: string, input: unknown) => ask(join(top, 'app'), backend as typeof renamer, name, input)

beforeEach(() => { top = mkdtempSync(join(tmpdir(), 'orrery files 日本語 📁 ')); box = join(top, 'my files 港'); mkdirSync(box); mkdirSync(join(top, 'app')) })
afterEach(() => rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))

describe('new names', () => {
  const item = (name: string, at = new Date(2026, 4, 3, 7, 8, 9).getTime(), taken: number | null = null): Item => ({ path: `C:\\Trip\\${name}`, name, at, taken })
  const names = (items: Item[], r: object): string[] => rename(items, { ...PLAIN, ...r }).map((x) => x.to)
  it('replaces, numbers, dates and changes capitals', () => {
    expect(names([item('IMG_001.JPG'), item('IMG_002.JPG')], { find: 'img_', replace: 'Kyoto ', lowerExt: true })).toEqual(['Kyoto 001.jpg', 'Kyoto 002.jpg'])
    expect(names([item('b.txt'), item('a.txt')], { template: '{folder} {n}', start: 9, digits: 3 })).toEqual(['Trip 009.txt', 'Trip 010.txt'])
    expect(names([item('a.txt')], { template: '{date} {time} {name}' })).toEqual(['2026-05-03 07.08.09 a.txt'])
    expect(names([item('the old-harbour_2.txt')], { capitals: 'title' })).toEqual(['The Old-Harbour_2.txt'])
    expect(names([item('2024-05-01 x.txt')], { find: String.raw`(\d+)-(\d+)-(\d+)`, replace: '$3.$2.$1', pattern: true })).toEqual(['01.05.2024 x.txt'])
    // Without a pattern, special characters are only themselves.
    expect(names([item('a.b (1).txt')], { find: ' (1)', replace: '$&' })).toEqual(['a.b$&.txt'])
    expect(names([item('.gitignore'), item('no ending')], { template: '{name}!' })).toEqual(['.gitignore!', 'no ending!'])
  })
  it('numbers in the chosen order', () => {
    const list = [item('10.txt', 3), item('9.txt', 5, 1), item('2.txt', 2)]
    expect(rename(list, { ...PLAIN, sort: 'name', template: '{n}' }).map((x) => x.from)).toEqual(['2.txt', '9.txt', '10.txt'])
    expect(rename(list, { ...PLAIN, sort: 'date', template: '{n}' }).map((x) => x.from)).toEqual(['9.txt', '2.txt', '10.txt'])
  })
  it('marks names that cannot work', () => {
    expect(rename([item('a.txt'), item('b.txt')], { ...PLAIN, template: 'SAME' }).map((x) => x.problem)).toEqual(['Another file would get the same name', 'Another file would get the same name'])
    for (const bad of ['a/b', 'a:b', 'con', 'NUL.txt', 'x.', 'x ', '', 'a\nb', '..', 'x'.repeat(241)]) expect(nameProblem(bad), bad).not.toBeNull()
    for (const good of ['a.txt', '.env', 'console.txt', '港 🌅.jpg']) expect(nameProblem(good), good).toBeNull()
    expect(typeof finder({ ...PLAIN, find: '(', pattern: true })).toBe('string')
  })
})

describe('bulk renamer', () => {
  it('swaps names in a circle, changes only capitals, and puts all of it back exactly', async () => {
    const [a, b, c, d] = [put('a.txt'), put('b.txt'), put('c.txt'), put('Shout 港.TXT')]
    const before = everything()
    const r = await go(renamer, [], { names: [{ path: a, to: 'b.txt' }, { path: b, to: 'c.txt' }, { path: c, to: 'a.txt' }, { path: d, to: 'shout 港.txt' }] })
    expect(r.end).toMatchObject({ type: 'done', data: { count: 4 } })
    expect(everything()).toEqual({ 'a.txt': 'c.txt', 'b.txt': 'a.txt', 'c.txt': 'b.txt', 'shout 港.txt': 'Shout 港.TXT' })
    expect(readdirSync(box)).toContain('shout 港.txt')
    const [past] = (await query(renamer, 'history', {})).data as { id: string; count: number }[]
    expect(past!.count).toBe(4)
    expect((await go(renamer, [], { undo: past!.id })).end).toMatchObject({ type: 'done', data: { back: 4, gone: 0 } })
    expect(everything()).toEqual(before)
    expect(readdirSync(box)).toContain('Shout 港.TXT')
    expect((await query(renamer, 'history', {})).data).toEqual([])
    expect((await go(renamer, [], { undo: past!.id })).end).toMatchObject({ message: 'That can no longer be undone.' })
  })
  it('never replaces a file, and changes nothing when any name is wrong', async () => {
    const [a, b] = [put('a.txt'), put('b.txt')]
    put('taken.txt')
    const before = everything()
    for (const [names, message] of [
      [[{ path: a, to: 'ok.txt' }, { path: b, to: 'Taken.txt' }], 'There is already a file called "Taken.txt".'], [[{ path: a, to: 'x.txt' }, { path: b, to: 'X.txt' }], 'Two files would both be called "X.txt".'],
      [[{ path: a, to: '..\\out.txt' }], '"..\\out.txt" cannot be used as a name.'], [[{ path: a, to: 'ok.txt' }, { path: join(box, 'gone.txt'), to: 'y.txt' }], '"gone.txt" is no longer there.']
    ] as const) {
      expect((await go(renamer, [], { names })).end).toMatchObject({ type: 'failed', message })
      expect(everything()).toEqual(before)
    }
  })
  it('puts everything back when one file is locked by another program', async () => {
    const names = Array.from({ length: 6 }, (_, i) => ({ path: put(`f${i}.txt`), to: `g${i}.txt` }))
    const before = everything()
    const lock = spawn('powershell.exe', ['-NoProfile', '-Command', '$f = [IO.File]::Open($env:LOCK, "Open", "Read", "None"); "locked"; [Console]::In.ReadLine() | Out-Null; $f.Close()'], { env: { ...process.env, LOCK: names[4]!.path }, windowsHide: true })
    await new Promise((r) => lock.stdout.once('data', r))
    const r = await go(renamer, [], { names })
    lock.stdin.end('\n')
    await new Promise((x) => lock.once('close', x))
    expect(r.end).toMatchObject({ type: 'failed', message: 'Windows would not let one of the files be moved.' })
    expect(everything()).toEqual(before)
  }, 20_000)
  it('puts everything back when it is stopped halfway', async () => {
    const names = Array.from({ length: 30 }, (_, i) => ({ path: put(`f${String(i).padStart(2, '0')}.txt`), to: `g${i}.txt` }))
    const before = everything()
    const stop = new AbortController()
    const r = await go(renamer, [], { names }, stop.signal, (m) => { if (m.type === 'progress' && (m.fraction ?? 0) > 0.4) stop.abort(new Error('Cancelled')) })
    expect(r.end.type).toBe('cancelled')
    expect(everything()).toEqual(before)
    expect((await query(renamer, 'history', {})).data).toEqual([])
  })
  it('reads when a photo was taken', async () => {
    const p = join(box, 'p.jpg')
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).withExif({ IFD2: { DateTimeOriginal: '2019:07:06 05:04:03' } }).jpeg().toFile(p)
    expect((await query(renamer, 'look', { paths: [p, put('n.txt')] })).data).toMatchObject([{ taken: new Date(2019, 6, 6, 5, 4, 3).getTime() }, { taken: null }])
  })
})

describe('folder organiser', () => {
  it('knows where things belong', () => {
    const f = (name: string, at = new Date(2025, 0, 9).getTime()) => ({ name, size: 1, at })
    expect(['a.JPG', 'b.pdf', 'c.mkv', 'd', 'e.7z', 'f.weird'].map((n) => folderFor(f(n), 'kind'))).toEqual(['Pictures', 'Documents', 'Videos', 'Other', 'Archives', 'Other'])
    expect([folderFor(f('a.JPG'), 'month'), folderFor(f('a.JPG'), 'year'), folderFor(f('a.JPG'), 'ext'), folderFor(f('a.b/c'), 'ext')]).toEqual(['2025\\01 January', '2025', 'JPG', 'Other'])
    expect(['desktop.ini', 'x.crdownload', 'Game.lnk', '.hidden', '~$doc.docx', 'a.txt'].map(leaveAlone)).toEqual([true, true, true, true, true, false])
    expect(freeName('a.txt', new Set(['a.txt', 'a (2).txt']))).toBe('a (3).txt')
  })
  it('sorts loose files only, keeps clashing names, and undoes it exactly', async () => {
    // It refuses to work inside AppData, where temporary folders are, so this one is made in the project.
    mkdirSync('test-results', { recursive: true })
    const own = mkdtempSync(join(process.cwd(), 'test-results', 'sort 港 '))
    try {
    box = own
    for (const n of ['a.jpg', 'b.pdf', 'x.crdownload', 'desktop.ini', 'noext', 'deep/inner.jpg', 'Pictures/a.jpg']) put(n)
    const before = everything()
    const r = await go(organiser, [box], { by: 'kind' })
    expect(r.end).toMatchObject({ type: 'done', data: { count: 3, folders: 3 } })
    expect(Object.keys(everything())).toEqual(['deep\\inner.jpg', 'desktop.ini', 'Documents\\b.pdf', 'Other\\noext', 'Pictures\\a (2).jpg', 'Pictures\\a.jpg', 'x.crdownload'].sort())
    expect(everything()['Pictures\\a.jpg']).toBe('Pictures/a.jpg')
    const [past] = (await query(organiser, 'history', {})).data as { id: string }[]
    // One tool cannot undo the other's work.
    expect((await go(renamer, [], { undo: past!.id })).end.type).toBe('failed')
    await go(organiser, [], { undo: past!.id })
    expect(everything()).toEqual(before)
    // Folders it made are gone again, and the one that was there stays.
    expect(readdirSync(box).sort()).toEqual(['Pictures', 'a.jpg', 'b.pdf', 'deep', 'desktop.ini', 'noext', 'x.crdownload'].sort())
    } finally { await rm(own, { recursive: true, force: true }) }
  })
  it('refuses folders that Windows and programs live in', async () => {
    for (const p of ['C:\\', 'D:/', 'C:\\Windows\\System32', 'c:\\program files\\x', 'C:\\Users', 'C:\\Users\\Ann', 'C:\\Users\\Ann\\AppData\\Local\\x', 'C:\\ProgramData']) expect(isUnsafeToSort(p), p).toBe(true)
    for (const p of ['C:\\Users\\Ann\\Downloads', 'C:\\Users\\Ann\\Desktop\\x', 'D:\\Photos']) expect(isUnsafeToSort(p), p).toBe(false)
    for (const p of ['C:\\', 'C:\\Users\\Ann\\Documents\\', 'C:/Users/Ann', '\\\\nas\\share', 'C:\\Windows', 'C:\\Program Files (x86)\\Steam', 'C:\\Users\\Ann\\AppData', 'C:\\Users\\Ann\\AppData\\Roaming']) expect(isGuarded(p), p).toBe(true)
    for (const p of ['C:\\Users\\Ann\\Documents\\old', 'D:\\Games', 'C:\\Users\\Ann\\AppData\\Local\\OldGame', '\\\\nas\\share\\x']) expect(isGuarded(p), p).toBe(false)
    expect((await query(organiser, 'look', { path: 'C:\\Windows' })).end).toMatchObject({ type: 'failed', message: 'Orrery will not sort this folder.' })
  })
})

describe('duplicate finder', () => {
  const big = (fill: string, end = ''): string => fill.repeat(100_000) + end
  it('finds copies by what they hold, not by name, size or start', async () => {
    put('one.bin', big('a')); put('sub/two 写真.bin', big('a')); put('three.bin', big('b')); put('near.bin', big('a', 'x')); put('near2.bin', big('a', 'y'))
    put('same name/one.bin', big('c')); put('empty1', ''); put('empty2', '')
    linkSync(join(box, 'three.bin'), join(box, 'three hard link.bin'))
    symlinkSync(join(box, 'sub'), join(box, 'loop'), 'junction')
    const r = await go(duplicates, [box, join(box, 'sub')], { least: 1 })
    const f = (r.end as { data: Findings }).data
    expect(f.groups).toHaveLength(1)
    expect(f.groups[0]!.files.map((x) => relative(box, x.path)).sort()).toEqual(['one.bin', 'sub\\two 写真.bin'])
    expect([f.groups[0]!.size, f.looked]).toEqual([100_000, 9])
  })
  it('keeps the right copy, and checks again before anything goes', async () => {
    const [a, b, c] = [put('a/x.bin', big('q')), put('longer/x.bin', big('q')), put('c.bin', big('q'))]
    utimesSync(a, 100, 100); utimesSync(b, 50, 50); utimesSync(c, 200, 200)
    const g = ((await go(duplicates, [box], { least: 1 })).end as { data: Findings }).data.groups[0]!
    expect([keeper(g, 'oldest'), keeper(g, 'newest'), keeper(g, 'shortest')]).toEqual([b, c, c])
    const pair = (path: string, keep: string) => ({ path, keep, hash: g.hash })
    expect((await query(duplicates, 'still', { pairs: [pair(a, c), pair(b, c)] })).data).toEqual([a, b])
    writeFileSync(a, big('q', 'changed'))
    expect((await query(duplicates, 'still', { pairs: [pair(a, c), pair(b, c), pair(c, c.toUpperCase())] })).data).toEqual([b])
    writeFileSync(c, 'the kept one changed')
    expect((await query(duplicates, 'still', { pairs: [pair(b, c)] })).data).toEqual([])
  })
  it('skips files it cannot open, and stops when asked', async () => {
    put('a.bin', big('z')); put('b.bin', big('z'))
    const stop = new AbortController()
    stop.abort(new Error('Cancelled'))
    expect((await go(duplicates, [box], { least: 1 }, stop.signal)).end.type).toBe('cancelled')
    expect((await go(duplicates, [join(box, 'gone')], { least: 1 })).end).toMatchObject({ type: 'failed', message: 'One of these folders is no longer there.' })
  })
})

describe('disk map', () => {
  it('adds up every folder', async () => {
    put('a/one.bin', 'x'.repeat(5000)); put('a/deep/two.bin', 'x'.repeat(3000)); put('港/three.bin', 'x'.repeat(2000)); put('four.txt', 'x'.repeat(10))
    for (let i = 0; i < 200; i++) put(`many/${i}`, 'yy')
    symlinkSync(join(box, 'a'), join(box, 'loop'), 'junction')
    const r = await go(map, [box], {})
    const { tree } = (r.end as { data: { tree: Node } }).data
    const real = Object.keys(everything()).filter((p) => !p.startsWith('loop')).reduce((n, p) => n + statSync(join(box, p)).size, 0)
    expect([tree.s, tree.f]).toEqual([real, 204])
    expect(find(tree, ['a'])).toMatchObject({ s: 8000, f: 2 })
    expect(find(tree, ['a', 'deep'])).toMatchObject({ s: 3000, f: 1 })
    expect(find(tree, ['nope'])).toBeNull()
    const many = find(tree, ['many'])!
    expect(many.c!.length).toBeLessThanOrEqual(161)
    expect(many.c!.at(-1)).toMatchObject({ rest: true })
    const sums = (n: Node): boolean => !n.c || (n.c.reduce((t, x) => t + x.s, 0) === n.s && n.c.every(sums))
    expect(sums(tree)).toBe(true)
  })
  it('draws areas in true proportion, inside the frame and never overlapping', () => {
    const nodes = [60, 25, 8, 4, 2, 1, 0].map((s, i): Node => ({ n: String(i), s, f: 1 }))
    for (const [w, h] of [[800, 500], [90, 700], [1000, 30]] as const) {
      const b = treemap(nodes, w, h)
      expect(b).toHaveLength(6)
      for (const x of b) { expect((x.w * x.h) / (w * h)).toBeCloseTo(x.node.s / 100, 5); expect(x.x >= -1e-6 && x.y >= -1e-6 && x.x + x.w <= w + 1e-6 && x.y + x.h <= h + 1e-6).toBe(true) }
      for (const [i, p] of b.entries()) for (const q of b.slice(i + 1)) expect(Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 1e-6 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 1e-6).toBe(false)
    }
  })
})
