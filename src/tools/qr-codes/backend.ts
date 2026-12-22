import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { z } from 'zod'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import { defineBackend, UserError } from '../../shared/backend'
import { loadStill } from '../../worker/images'

const from = createRequire(import.meta.url)
let ready: Promise<unknown> | null = null
/** The reader's engine comes from the app itself. Left alone, it would be fetched from the internet. */
const engine = (): Promise<unknown> => (ready ??= readFile(from.resolve('zxing-wasm/reader/zxing_reader.wasm')).then((b) => prepareZXingModule({ overrides: { wasmBinary: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }, fireImmediately: true })))
export interface Read { text: string; format: string; box: [number, number][]; width: number; height: number }

export default defineBackend({
  options: z.object({ name: z.string().max(150), kind: z.enum(['png', 'svg']), svg: z.string().max(3_000_000).regex(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" [\w=" .:-]*>(<rect [\w=" #.-]*\/>)?<path d="[\dMhvz -]*" fill="#[0-9a-f]{6}"\/><\/svg>$/i, 'That is not one of Orrery\'s codes') }),
  queries: {
    async read(ctx, input) {
      const { path } = z.object({ path: z.string() }).parse(input)
      await engine()
      const image = await loadStill(ctx, path)
      for (const width of [2000, 900]) {
        const { data, info } = await image.open().rotate().flatten({ background: '#ffffff' }).resize({ width, height: width, fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').ensureAlpha().raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true })
        const got = (await readBarcodes({ data: new Uint8ClampedArray(data), width: info.width, height: info.height, colorSpace: 'srgb' } as ImageData, { tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 20 })).filter((c) => c.isValid)
        if (got.length) return { data: got.map((c): Read => ({ text: c.text, format: c.format, width: info.width, height: info.height, box: [c.position.topLeft, c.position.topRight, c.position.bottomRight, c.position.bottomLeft].map((p) => [p.x, p.y]) })) }
      }
      return { data: [] }
    }
  },
  async run(ctx) {
    const { name, kind, svg } = ctx.options
    if (!svg) throw new UserError('There is no code yet.', 'Write something first.')
    await ctx.output({ name: name || 'QR code', ext: kind }, async (temp) => void (kind === 'svg' ? await (await import('node:fs/promises')).writeFile(temp, svg) : await sharp(Buffer.from(svg)).png({ palette: true }).toFile(temp)))
  }
})
