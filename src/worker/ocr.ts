import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Sharp } from 'sharp'
import sharp from 'sharp'
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js'
import { UserError, type BaseContext } from '../shared/backend'
import type { Line, Reading } from '../shared/ocr'

/** Worker threads and engine files cannot be read from inside the app archive. */
const unpacked = (p: string): string => p.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked')
const from = createRequire(import.meta.url)
const folder = (name: string): string => unpacked(dirname(from.resolve(`${name}/package.json`)))

export interface Reader { read(image: Sharp): Promise<Reading> }

/** Starts the text reader, which works without the internet, and always stops it again. */
export async function withReader<T>(ctx: BaseContext, work: (r: Reader) => Promise<T>): Promise<T> {
  ctx.signal.throwIfAborted()
  let worker: Worker | null = null
  let fail: (e: unknown) => void = () => {}
  const broken = new Promise<never>((_, reject) => { fail = reject })
  broken.catch(() => {})
  const stop = (): void => fail(ctx.signal.reason)
  ctx.signal.addEventListener('abort', stop)
  try {
    const starting = createWorker('eng', OEM.LSTM_ONLY, {
      langPath: join(folder('@tesseract.js-data/eng'), '4.0.0_best_int'), workerPath: join(folder('tesseract.js'), 'src/worker-script/node/index.js'), cacheMethod: 'none', gzip: true,
      errorHandler: (e: unknown) => fail(new UserError('The text reader stopped unexpectedly.', 'Try again.', String(e)))
    })
    void starting.then((w) => { if (ctx.signal.aborted) void w.terminate() }, () => {})
    const ready = (worker = await Promise.race([starting, broken]))
    return await work({ read: (image) => Promise.race([read(ready, image, () => ctx.signal.throwIfAborted()), broken]) })
  } finally {
    ctx.signal.removeEventListener('abort', stop)
    await worker?.terminate()
  }
}

interface Pass { text: string; sure: number; lines: Line[]; /** The words were read running up or down the page. */ sideways: boolean }

async function read(worker: Worker, source: Sharp, check: () => void): Promise<Reading> {
  const { data, info } = await source.flatten({ background: '#ffffff' }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true })
  const { width, height, channels } = info
  const plain = (): Sharp => sharp(data, { raw: { width, height, channels } })
  // Small letters read much better enlarged, and huge pictures only take longer.
  const longest = Math.max(width, height)
  const k = longest < 700 ? 3 : longest < 1700 ? 2 : longest > 5000 ? 5000 / longest : 1
  const pass = async (turn: 0 | 90 | 180 | 270, scattered = false): Promise<Pass> => {
    const [w, h] = [Math.round(width * k), Math.round(height * k)]
    const png = await plain().resize(w, h, { fit: 'fill', kernel: 'cubic' }).rotate(turn).withMetadata({ density: 300 }).png({ compressionLevel: 1 }).toBuffer()
    // Asking a reader that has been stopped would fail far from here, where nothing can catch it.
    check()
    await worker.setParameters({ tessedit_pageseg_mode: scattered ? PSM.SPARSE_TEXT : PSM.AUTO })
    const { data: got } = await worker.recognize(png, { rotateAuto: true }, { text: true, blocks: true })
    const tilt = -(got.rotateRadians ?? 0)
    const [tw, th] = turn % 180 ? [h, w] : [w, h]
    /** Undoes the levelling, then the quarter turn, then the enlargement. */
    const back = (x: number, y: number): [number, number] => {
      const [dx, dy] = [x - tw / 2, y - th / 2]
      const [px, py] = [Math.cos(tilt) * dx - Math.sin(tilt) * dy + tw / 2, Math.sin(tilt) * dx + Math.cos(tilt) * dy + th / 2]
      const [qx, qy] = turn === 90 ? [py, h - px] : turn === 180 ? [w - px, h - py] : turn === 270 ? [w - py, px] : [px, py]
      return [qx / k, qy / k]
    }
    const found = (got.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
    const long = found.flatMap((l) => l.words).filter((x) => x.text.length > 3)
    const sideways = long.filter((x) => x.bbox.y1 - x.bbox.y0 > x.bbox.x1 - x.bbox.x0).length > long.length / 2
    const lines = found.map((l): Line => {
      const row = l.rowAttributes as { rowHeight?: number; row_height?: number } | undefined
      const size = Math.max(4, row?.rowHeight ?? l.bbox.y1 - l.bbox.y0)
      const foot = l.baseline.y0 || l.bbox.y1
      return {
        size: size / k,
        // Every box runs from the top of the row to the foot of the letters, so a line sits level.
        words: l.words.filter((x) => x.text.trim()).map((x) => {
          const top = Math.min(x.bbox.y0, foot - 1)
          const [px, py] = back(x.bbox.x0, top)
          return { text: x.text, sure: x.confidence, x: px, y: py, w: (x.bbox.x1 - x.bbox.x0) / k, h: (foot - top) / k, angle: tilt - (turn * Math.PI) / 180 }
        })
      }
    }).filter((l) => l.words.length)
    return { text: got.text.trim(), sure: got.confidence, lines, sideways }
  }
  let best = await pass(0)
  // A sideways or upside-down page reads as nonsense, so try the other ways round.
  const empty = (p: Pass): boolean => p.text.length < 4 || p.sideways
  if (best.sure < 72 || empty(best)) for (const turn of [180, 90, 270] as const) {
    const other = await pass(turn)
    if (!empty(other) && (empty(best) || other.sure > best.sure + 12)) best = other
    if (best.sure > 82 && !empty(best)) break
  }
  // Labels dotted about a picture do not look like a page, so look for loose words before giving up.
  if (empty(best)) best = await pass(0, true)
  // Pictures without words give a few stray marks. Saying "nothing found" is more honest.
  const words = best.lines.flatMap((l) => l.words)
  if (best.sure < 35 || !words.some((x) => x.sure > 60 && /[\p{L}\p{N}]{2}/u.test(x.text))) return { text: '', sure: 0, lines: [], width, height }
  return { text: best.text, sure: best.sure, lines: best.lines, width, height }
}
