import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATEGORIES, starPoint } from '../../src/shared/categories'
import { formatBytes, shortenName } from '../../src/shared/format'
import { acceptsFile, acceptsUrl, parseWebUrl, type ToolManifest } from '../../src/shared/manifest'
import { searchTools } from '../../src/shared/search'
import { THEMES } from '../../src/shared/state'
import { chordOf, shortcutFor } from '../../src/renderer/lib/keys'
import { neighbour, positionOf, skyFor } from '../../src/renderer/home/geometry'
import { placedTools } from '../../src/renderer/lib/registry'
import { readExpected } from '../../src/tools/checksum/hash'
import { resizeOptions, targetSize, type ResizeOptions } from '../../src/tools/image-resizer/size'

const files = import.meta.glob<{ default: ToolManifest }>('../../src/tools/*/manifest.ts', { eager: true })
const tools = Object.values(files).map((m) => m.default)
const find = (q: string): string[] => searchTools(tools, q).map((t) => t.id)

describe('manifests', () => {
  it('cover all 64 tools, numbered once each, in folders that match their ids', () => {
    expect(tools.map((t) => t.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i + 1))
    for (const [path, m] of Object.entries(files)) expect(path.split('/').at(-2)).toBe(m.default.id)
    expect(readdirSync('src/tools')).toHaveLength(64)
  })
  it('match the drawn constellations', () => {
    for (const c of CATEGORIES) {
      expect(tools.filter((t) => t.category === c.id), c.id).toHaveLength(c.points.length)
      for (const [a, b] of c.lines) expect(c.points[a] && c.points[b]).toBeTruthy()
    }
  })
  it('give a 65th tool a free place without editing the figure', () => {
    for (const c of CATEGORIES) for (let i = 0; i < 4; i++) {
      const [x, y] = starPoint(c, c.points.length + i)
      for (const [px, py] of c.points) expect(Math.hypot(x - px, y - py), `${c.id} extra ${i}`).toBeGreaterThan(29)
    }
  })
  it('accept files and links correctly', () => {
    const byId = (id: string): ToolManifest => tools.find((t) => t.id === id)!
    expect(acceptsFile(byId('image-resizer'), '写真 📷.JPG')).toBe(true)
    expect(acceptsFile(byId('image-resizer'), 'notes.pdf')).toBe(false)
    expect(acceptsFile(byId('checksum'), 'README')).toBe(true)
    expect(acceptsUrl(byId('youtube-downloader'), new URL('https://www.youtube.com/watch?v=1'))).toBe(true)
    expect(acceptsUrl(byId('youtube-downloader'), new URL('https://notyoutube.com/'))).toBe(false)
    expect(parseWebUrl('javascript:alert(1)')).toBeNull()
    expect(parseWebUrl('two words https://a.b')).toBeNull()
  })
})

describe('search', () => {
  it('finds tools by the job, not only the name', () => {
    expect(find('make smaller').slice(0, 5)).toEqual(expect.arrayContaining(['pdf-compress', 'image-compressor', 'video-compress']))
    expect(find('discord')[0]).toBe('video-compress')
    expect(find('heic')[0]).toBe('image-converter')
    expect(find('gif')[0]).toBe('gif-maker')
    expect(find('ocr')[0]).toBe('pdf-ocr')
  })
  it('forgives a typo and ignores nonsense', () => {
    expect(find('resizr')[0]).toBe('image-resizer')
    expect(find('screnshot')[0]).toBe('screenshot')
    expect(find('zzqx')).toEqual([])
    expect(find('   ')).toEqual([])
  })
  it('sends a link to the right downloader first', () => {
    expect(find('https://youtu.be/abc')[0]).toBe('youtube-downloader')
    expect(find('https://x.com/a/status/1')[0]).toBe('x-downloader')
    expect(find('https://www.reddit.com/r/a')[0]).toBe('universal-downloader')
  })
  it('puts tools that work ahead of ones that do not', () => {
    expect(searchTools(tools, 'make smaller', { isBuilt: (id) => id === 'image-resizer' })[0]?.id).toBe('image-resizer')
  })
})

describe('chart', () => {
  it('reaches every star with the arrow keys', () => {
    const sky = skyFor(1280, 640)
    const seen = new Set(['image-resizer'])
    const queue = ['image-resizer']
    while (queue.length) {
      const id = queue.pop()!
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
        const next = neighbour(sky, placedTools, id, key)?.tool.id
        if (next && !seen.has(next)) { seen.add(next); queue.push(next) }
      }
    }
    expect(seen.size).toBe(64)
  })
  it('keeps stars inside the chart and far enough apart to click, at the smallest window too', () => {
    for (const [w, h] of [[960, 526], [1280, 646], [2560, 1300]] as const) {
      const at = placedTools.map((p) => positionOf(skyFor(w, h), p))
      at.forEach(([x, y], i) => {
        expect(x > 20 && x < w - 20 && y > 18 && y < h - 18, placedTools[i]!.tool.id).toBe(true)
        at.slice(i + 1).forEach(([x2, y2]) => expect(Math.hypot(x - x2, y - y2), placedTools[i]!.tool.id).toBeGreaterThan(22))
      })
    }
  })
})

describe('themes', () => {
  const css = readFileSync('src/renderer/styles/tokens.css', 'utf8')
  const lum = (hex: string): number => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
  }
  const ratio = (a: string, b: string): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
    return (hi + 0.05) / (lo + 0.05)
  }
  it.each(THEMES.map((t) => t.id))('%s is readable', (id) => {
    const block = css.split(`[data-theme='${id}'] {`)[1]!.split('}')[0]!
    const v = Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]))
    for (const back of ['chrome', 'field', 'panel', 'raised']) {
      expect(ratio(v['text']!, v[back]!), `text on ${back}`).toBeGreaterThanOrEqual(7)
      for (const c of ['dim', 'signal', 'danger']) expect(ratio(v[c]!, v[back]!), `${c} on ${back}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(ratio(v['on-accent']!, v['accent']!)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('small helpers', () => {
  it('reads key presses', () => {
    const key = (k: string, m = {}) => chordOf({ key: k, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...m })
    expect(key('k', { ctrlKey: true })).toBe('Ctrl+K')
    expect(key('?', { shiftKey: true })).toBe('?')
    expect(key('Shift', { shiftKey: true })).toBeNull()
    expect(shortcutFor('L', {})).toBe('toggleView')
    expect(shortcutFor('L', { toggleView: 'V' })).toBeNull()
  })
  it('formats sizes and names', () => {
    expect([999, 1500, 999_960, 25_000_000].map(formatBytes)).toEqual(['999 B', '1.5 KB', '1.0 MB', '25 MB'])
    expect(shortenName(`${'星'.repeat(80)}.png`, 20)).toMatch(/^星+…星*\.png$/)
  })
  it('recognises pasted checksums', () => {
    expect(readExpected(`SHA256: ${'AB'.repeat(32)}  file.zip`)).toEqual({ algorithm: 'sha256', value: 'ab'.repeat(32) })
    expect(readExpected('hello')).toBeNull()
  })
  it('works out resize targets', () => {
    const o = (p: Partial<ResizeOptions>): ResizeOptions => ({ mode: 'fit', width: 1920, height: 1080, percent: 50, fill: 'crop', allowEnlarge: false, ...p })
    expect(targetSize({ width: 4000, height: 3000 }, o({}))).toEqual({ width: 1440, height: 1080 })
    expect(targetSize({ width: 4000, height: 3000 }, o({ height: null }))).toEqual({ width: 1920, height: 1440 })
    expect(targetSize({ width: 100, height: 50 }, o({}))).toEqual({ width: 100, height: 50 })
    expect(targetSize({ width: 100, height: 50 }, o({ allowEnlarge: true }))).toEqual({ width: 1920, height: 960 })
    expect(targetSize({ width: 100, height: 50 }, o({ mode: 'percent' }))).toEqual({ width: 50, height: 25 })
    expect(targetSize({ width: 9000, height: 2 }, o({ mode: 'percent', percent: 1 })).height).toBe(1)
    expect(resizeOptions.safeParse(o({ width: null, height: null })).success).toBe(false)
    expect(resizeOptions.safeParse(o({ mode: 'exact', width: null })).success).toBe(false)
  })
})
