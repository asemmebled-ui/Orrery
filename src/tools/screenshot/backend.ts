import { copyFile } from 'node:fs/promises'
import { z } from 'zod'
import { defineBackend } from '../../shared/backend'
import sharp from 'sharp'

export default defineBackend({
  options: z.object({ name: z.string().min(1).max(200), ext: z.enum(['png', 'jpg']) }),
  // The window draws the marks and hands over the finished picture.
  run: async (ctx) => void (await ctx.output({ name: ctx.options.name, ext: ctx.options.ext }, async (temp) => { if (ctx.options.ext === 'png') await copyFile(ctx.files[0]!, temp); else await sharp(ctx.files[0]!).flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toFile(temp) }))
})
