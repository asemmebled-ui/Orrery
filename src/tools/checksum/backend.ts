import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { z } from 'zod'
import { defineBackend } from '../../shared/backend'
import type { Checksums } from './hash'

export default defineBackend({
  options: z.object({}),
  async run(ctx) {
    const sizes = await Promise.all(ctx.files.map((f) => stat(f).then((s) => s.size, () => 0)))
    const total = sizes.reduce((a, b) => a + b, 0)
    const results: Checksums[] = []
    let read = 0
    ctx.progress(0, 'Reading')
    await ctx.eachFile(async (path) => {
      const md5 = createHash('md5')
      const sha1 = createHash('sha1')
      const sha256 = createHash('sha256')
      for await (const chunk of createReadStream(path, { highWaterMark: 1 << 20, signal: ctx.signal }) as AsyncIterable<Buffer>) {
        md5.update(chunk)
        sha1.update(chunk)
        sha256.update(chunk)
        read += chunk.length
        ctx.progress(total ? read / total : null, basename(path))
      }
      results.push({ path, md5: md5.digest('hex'), sha1: sha1.digest('hex'), sha256: sha256.digest('hex') })
    })
    return results
  }
})
