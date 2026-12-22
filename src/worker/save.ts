import { z } from 'zod'
import { defineBackend, UserError, type Backend } from '../shared/backend'
import { writeFile } from 'node:fs/promises'

/** For tools that make text in the window and only need it written to a file. */
export const makeSaver = (kinds: readonly [string, ...string[]], queries: Backend['queries'] = {}): Backend => defineBackend({
  options: z.object({ name: z.string().max(200), ext: z.enum(kinds), text: z.string().max(100_000_000) }),
  queries,
  async run(ctx) {
    const { name, ext, text } = ctx.options as { name: string; ext: string; text: string }
    if (!text) throw new UserError('There is nothing to save yet.', 'Write or paste something first.')
    ctx.title(`${name || 'Untitled'}.${ext}`)
    await ctx.output({ name: name || 'Untitled', ext }, (temp) => writeFile(temp, text))
  }
}) as Backend
