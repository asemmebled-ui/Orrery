import { copyFile, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'

export default defineBackend({
  options: z.object({ name: z.string().max(200), ext: z.enum(['md', 'html', 'pdf']), text: z.string().max(50_000_000) }),
  async run(ctx) {
    const { name, ext, text } = ctx.options
    ctx.title(`${name || 'Untitled'}.${ext}`)
    // The PDF is printed by the window's side of the app, which hands over the finished file.
    if (ext === 'pdf' && !ctx.files[0]) throw new UserError('The PDF could not be made.', 'Try again.')
    if (ext !== 'pdf' && !text) throw new UserError('There is nothing to save yet.', 'Write something first.')
    await ctx.output({ name: name || 'Untitled', ext }, (temp) => (ext === 'pdf' ? copyFile(ctx.files[0]!, temp) : writeFile(temp, text)))
  }
})
