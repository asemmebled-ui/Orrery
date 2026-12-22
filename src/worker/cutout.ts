import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, rename, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { basename, join, resolve } from 'node:path'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import sharp from 'sharp'
import { UserError, type BaseContext } from '../shared/backend'
import type { LoadedImage } from './images'
import { claimWhenFree } from './lock'

const SIDE = 1024
const MEAN = [0.485, 0.456, 0.406]
const DEV = [0.229, 0.224, 0.225]
type Runtime = { InferenceSession: { create(path: string, o?: object): Promise<InferenceSession> }; Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => Tensor }

let runtime: Runtime | null = null
let held: { path: string; session: Promise<InferenceSession> } | null = null
let idle: NodeJS.Timeout | undefined

/** Loading takes several seconds, so the model stays for a while. Between pictures it holds about 400 MB. */
async function withSession<T>(path: string, work: (s: InferenceSession, r: Runtime) => Promise<T>): Promise<T> {
  clearTimeout(idle)
  runtime ??= createRequire(import.meta.url)('onnxruntime-node') as Runtime
  held ??= { path, session: runtime.InferenceSession.create(path, {
    executionProviders: ['cpu'],
    // Measured: with the memory pool on, one picture takes 12 GB instead of 6, and never gives it back.
    enableCpuMemArena: false,
    enableMemPattern: false,
    // More threads than fast cores makes it slower.
    intraOpNumThreads: Math.min(8, Math.max(2, Math.floor(availableParallelism() / 2)))
  }) }
  try {
    return await work(await held.session, runtime)
  } catch (e) {
    held = null
    throw e
  } finally {
    clearTimeout(idle)
    idle = setTimeout(() => { const h = held; held = null; void h?.session.then((s) => s.release()).catch(() => {}) }, 180_000)
    idle.unref()
  }
}

/** Where the result for a file is kept until the app closes, so saving after a preview does not repeat the work. */
async function keptMask(ctx: BaseContext, file: string): Promise<string | null> {
  const folder = basename(ctx.tempDir) === 'lookups' ? ctx.tempDir : resolve(ctx.tempDir, '..', 'lookups')
  if (!existsSync(folder)) return null
  const s = await stat(file)
  return join(folder, `mask-${createHash('sha256').update(`${file}|${s.mtimeMs}|${s.size}`).digest('hex').slice(0, 32)}`)
}

/** How much of each pixel belongs to the subject, as a one-channel picture of 1024 by 1024. */
async function findSubject(ctx: BaseContext, dir: string, file: string, image: LoadedImage): Promise<Buffer> {
  const kept = await keptMask(ctx, file)
  // Two at once would need twice the memory, so a second one waits. It may then find the answer ready.
  const release = await claimWhenFree(dir, 'in-use', ctx.signal)
  try {
    const known = kept && await readFile(kept).catch(() => null)
    if (known && known.length === SIDE * SIDE) return known
    const mask = await runModel(ctx, dir, image)
    if (kept) { const temp = `${kept}-${randomUUID()}`; await writeFile(temp, mask); await rename(temp, kept) }
    return mask
  } finally {
    await release()
  }
}

async function runModel(ctx: BaseContext, dir: string, image: LoadedImage): Promise<Buffer> {
  const rgb = await image.openPlain().toColourspace('srgb').flatten({ background: '#ffffff' }).resize(SIDE, SIDE, { fit: 'fill' }).removeAlpha().raw({ depth: 'uchar' }).toBuffer()
  const input = new Float32Array(3 * SIDE * SIDE)
  for (let i = 0; i < SIDE * SIDE; i++) for (let c = 0; c < 3; c++) input[c * SIDE * SIDE + i] = (rgb[i * 3 + c]! / 255 - MEAN[c]!) / DEV[c]!
  ctx.signal.throwIfAborted()
  try {
    const out = await withSession(join(dir, 'model.onnx'), (s, r) => s.run({ [s.inputNames[0]!]: new r.Tensor('float32', input, [1, 3, SIDE, SIDE]) }).then((o) => o[s.outputNames[s.outputNames.length - 1]!]!.data as Float32Array))
    // The run cannot be interrupted from inside. When someone cancels, the app ends this process.
    ctx.signal.throwIfAborted()
    return Buffer.from(Uint8Array.from(out, (v) => Math.round(255 / (1 + Math.exp(-v)))))
  } catch (e) {
    if (ctx.signal.aborted) throw e
    throw new UserError('The model could not run.', 'It needs about 6 GB of free memory. Close other programs and try again.', String(e))
  }
}

export interface Cutout { /** Clear everywhere but the subject, in standard colour, 8 bits, four channels. */ data: Buffer; width: number; height: number; /** Where the subject is, or null when none was found. */ box: { left: number; top: number; width: number; height: number } | null }

export async function cutOut(ctx: BaseContext, dir: string, file: string, image: LoadedImage, most = Infinity): Promise<Cutout> {
  const mask = await findSubject(ctx, dir, file, image)
  const k = Math.min(1, most / Math.max(image.width, image.height))
  const [width, height] = [Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))]
  const { data } = await image.openPlain().toColourspace('srgb').ensureAlpha().resize(width, height, { fit: 'fill' }).raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true })
  const alpha = await sharp(mask, { raw: { width: SIDE, height: SIDE, channels: 1 } }).resize(width, height, { fit: 'fill', kernel: 'cubic' }).extractChannel(0).raw().toBuffer()
  ctx.signal.throwIfAborted()
  const inside = await spread(data, alpha, width, height)
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
    // Very faint and nearly solid values are noise from the model.
    const a = Math.min(255, Math.max(0, ((alpha[i]! - 8) * 255) / 239))
    if (a > 0 && a < 250) for (let c = 0; c < 3; c++) { const t = a / 250; data[i * 4 + c] = data[i * 4 + c]! * t + inside[i * 3 + c]! * (1 - t) }
    data[i * 4 + 3] = Math.round((a * data[i * 4 + 3]!) / 255)
    if (a > 25) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  }
  return { data, width, height, box: x1 < 0 ? null : { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } }
}

/** The subject's own colours carried outwards, so half-clear edges do not keep a rim of the old background. */
async function spread(data: Buffer, alpha: Buffer, width: number, height: number): Promise<Buffer> {
  const k = Math.min(1, 700 / Math.max(width, height))
  const [w, h] = [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))]
  const small = await sharp(data, { raw: { width, height, channels: 4 }, limitInputPixels: false }).removeAlpha().resize(w, h, { fit: 'fill' }).raw().toBuffer()
  const a = await sharp(alpha, { raw: { width, height, channels: 1 }, limitInputPixels: false }).resize(w, h, { fit: 'fill' }).extractChannel(0).raw().toBuffer()
  const sum = new Float32Array(w * h * 4)
  for (let i = 0; i < w * h; i++) { const m = a[i]! > 240 ? 1 : 0; sum[i * 4 + 3] = m; for (let c = 0; c < 3; c++) sum[i * 4 + c] = small[i * 3 + c]! * m }
  const r = Math.max(2, Math.round(Math.max(w, h) / 120))
  for (let pass = 0; pass < 2; pass++) { slide(sum, w, h, r, true); slide(sum, w, h, r, false) }
  const out = Buffer.from(small)
  for (let i = 0; i < w * h; i++) { const m = sum[i * 4 + 3]!; if (m > 0.004) for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.min(255, Math.max(0, Math.round(sum[i * 4 + c]! / m))) }
  return sharp(out, { raw: { width: w, height: h, channels: 3 } }).resize(width, height, { fit: 'fill' }).raw().toBuffer()
}

/** A running average along rows or columns. */
function slide(v: Float32Array, w: number, h: number, r: number, across: boolean): void {
  const [lines, length, step, next] = across ? [h, w, 4, w * 4] : [w, h, w * 4, 4]
  const row = new Float32Array(length)
  for (let l = 0; l < lines; l++) for (let c = 0; c < 4; c++) {
    const at = l * next + c
    for (let i = 0; i < length; i++) row[i] = v[at + i * step]!
    let total = 0
    for (let i = -r; i <= r; i++) total += row[Math.min(length - 1, Math.max(0, i))]!
    for (let i = 0; i < length; i++) { v[at + i * step] = total / (r * 2 + 1); total += row[Math.min(length - 1, i + r + 1)]! - row[Math.max(0, i - r)]! }
  }
}
