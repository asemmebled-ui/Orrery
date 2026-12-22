export interface Cue { start: number; end: number; text: string }
export type SubKind = 'srt' | 'vtt' | 'ass'
export interface Look { /** Share of the picture's height. */ size: number; colour: string; edge: 'outline' | 'box' | 'none'; place: 'bottom' | 'top'; bold: boolean }
export const ENCODINGS = [['auto', 'Work it out'], ['utf-8', 'Unicode (UTF-8)'], ['windows-1252', 'Western European'], ['windows-1250', 'Central European'], ['windows-1251', 'Cyrillic'], ['shift_jis', 'Japanese'], ['gb18030', 'Chinese, simplified'], ['big5', 'Chinese, traditional'], ['euc-kr', 'Korean']] as const
export type EncodingName = (typeof ENCODINGS)[number][0]

/** Old subtitle files do not say which alphabet they use, so this has to work it out. */
export function decode(bytes: Uint8Array, as: EncodingName = 'auto'): string {
  const read = (name: string, fatal: boolean): string => new TextDecoder(name, { fatal }).decode(bytes)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return read('utf-16le', false)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return read('utf-16be', false)
  if (as !== 'auto') return read(as, false)
  try { return read('utf-8', true) } catch { /* not Unicode */ }
  try {
    const t = read('shift_jis', true)
    // Western text can also pass as Japanese by accident, but not with this much kana.
    if ((t.match(/[\u3040-\u30ff]/g) ?? []).length > 4) return t
  } catch { /* not Japanese */ }
  return read('windows-1252', false)
}

const CLOCK = String.raw`(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})`
const LINE = new RegExp(String.raw`^\s*${CLOCK}\s*-->\s*${CLOCK}`)
const secs = (m: (string | undefined)[]): number => Number(m[0] ?? 0) * 3600 + Number(m[1]) * 60 + Number(m[2]) + Number((m[3] ?? '0').padEnd(3, '0')) / 1000

export function parseSubs(text: string, kind: SubKind): Cue[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const cues: Cue[] = []
  if (kind === 'ass') {
    for (const l of lines) {
      const f = /^Dialogue:/i.test(l) ? l.slice(9).split(',') : null
      if (!f || f.length < 10) continue
      const t = (s = ''): number => { const m = /(\d+):(\d+):(\d+)[.:](\d+)/.exec(s); return m ? secs([m[1], m[2], m[3], m[4]]) : NaN }
      const [start, end] = [t(f[1]), t(f[2])]
      const words = f.slice(9).join(',').replace(/\{[^}]*\}/g, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ').trim()
      if (end > start && words) cues.push({ start, end, text: words })
    }
    return cues.sort((a, b) => a.start - b.start)
  }
  let now: { start: number; end: number; lines: string[] } | null = null
  const close = (): void => {
    if (!now) return
    let body = now.lines
    if (kind === 'vtt') { const gap = body.findIndex((l) => !l.trim()); if (gap >= 0) body = body.slice(0, gap) }
    else {
      // What is left at the end is the next cue's number.
      while (body.length && !body.at(-1)!.trim()) body.pop()
      if (/^\s*\d+\s*$/.test(body.at(-1) ?? '') && !body.at(-2)?.trim() && body.length > 1) body.pop()
    }
    const words = clean(body.join('\n')).trim()
    if (words && now.end > now.start) cues.push({ start: now.start, end: now.end, text: words })
  }
  for (const l of lines) {
    const m = LINE.exec(l)
    if (m) { close(); now = { start: secs(m.slice(1, 5)), end: secs(m.slice(5, 9)), lines: [] } }
    else now?.lines.push(l)
  }
  close()
  return cues.sort((a, b) => a.start - b.start)
}

/** Keeps bold, italic and underline, which every format shares. */
const clean = (t: string): string => t.replace(/\{\\[^}]*\}/g, '').replace(/<(?!\/?[biu]>)[^>\n]*>/gi, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
export const plain = (t: string): string => t.replace(/<\/?[biu]>/gi, '')

export const shifted = (cues: Cue[], by: number): Cue[] => cues.map((c) => ({ ...c, start: Math.max(0, c.start + by), end: c.end + by })).filter((c) => c.end > c.start + 0.001)

const clock = (t: number, sep: string, places: number): string => {
  const unit = 10 ** places
  const n = Math.round(t * unit)
  const s = Math.floor(n / unit)
  const two = (v: number): string => String(v).padStart(2, '0')
  return `${places === 2 ? Math.floor(s / 3600) : two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${sep}${String(n % unit).padStart(places, '0')}`
}
export const toSrt = (cues: Cue[]): string => cues.map((c, i) => `${i + 1}\n${clock(c.start, ',', 3)} --> ${clock(c.end, ',', 3)}\n${c.text}\n`).join('\n')

/** Written for a page of the video's own size, so sizes here are real pixels. */
export function toAss(cues: Cue[], look: Look, width: number, height: number): string {
  const px = Math.round(look.size * height)
  const bgr = (hex: string, alpha = '00'): string => `&H${alpha}${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase()
  const edge = look.edge === 'none' ? 0 : Math.max(1, Math.round(px * (look.edge === 'box' ? 0.16 : 0.075)))
  const words = (t: string): string => t.replace(/\\/g, '\\\u2060').replace(/\{/g, '\\{').replace(/<([biu])>/gi, (_, x: string) => `{\\${x.toLowerCase()}1}`).replace(/<\/([biu])>/gi, (_, x: string) => `{\\${x.toLowerCase()}0}`).replace(/\n/g, '\\N')
  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${width}`, `PlayResY: ${height}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]', 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Arial,${px},${bgr(look.colour)},${bgr(look.colour)},${bgr('#000000', look.edge === 'box' ? '50' : '00')},${bgr('#000000', '50')},${look.bold ? -1 : 0},0,0,0,100,100,0,0,${look.edge === 'box' ? 3 : 1},${edge},0,${look.place === 'top' ? 8 : 2},${Math.round(width * 0.05)},${Math.round(width * 0.05)},${Math.round(height * 0.05)},1`, '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...cues.map((c) => `Dialogue: 0,${clock(c.start, '.', 2)},${clock(c.end, '.', 2)},Default,,0,0,0,,${words(c.text)}`), ''
  ].join('\n')
}

/** Moves an ASS file in time and leaves its own styling alone. */
export const shiftAss = (text: string, by: number): string => text.split(/\r\n|\r|\n/).flatMap((l) => {
  const m = /^((?:Dialogue|Comment):[^,]*,)([^,]+),([^,]+),(.*)$/i.exec(l)
  if (!m || !by) return [l]
  const t = (s: string): number => { const x = /(\d+):(\d+):(\d+)[.:](\d+)/.exec(s); return x ? secs([x[1], x[2], x[3], x[4]]) + by : 0 }
  return t(m[3]!) <= 0 ? [] : [`${m[1]}${clock(Math.max(0, t(m[2]!)), '.', 2)},${clock(t(m[3]!), '.', 2)},${m[4]}`]
}).join('\n')
