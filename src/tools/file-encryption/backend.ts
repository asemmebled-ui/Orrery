import { randomUUID } from 'node:crypto'
import { copyFile, rename, rm } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { isLocked, lock, unlock } from './vault'

export default defineBackend({
  options: z.object({ make: z.enum(['lock', 'unlock']), password: z.string().min(1).max(1000) }),
  queries: { look: async (_, input) => ({ data: await isLocked(z.object({ path: z.string() }).parse(input).path) }) },
  async run(ctx) {
    const { make, password } = ctx.options
    if (make === 'lock' && [...password].length < 8) throw new UserError('This password is too short.', 'Use at least 8 characters. Several unrelated words are strong and easy to remember.')
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => {
      const say = (f: number): void => ctx.progress((i + f) / total, `${make === 'lock' ? 'Locking' : 'Unlocking'}${total > 1 ? ` ${i + 1} of ${total}` : ''}`)
      say(0)
      if (make === 'lock') {
        if (await isLocked(file)) throw new UserError('This file is already locked.', 'Unlock it first if you want another password.')
        return void (await ctx.output({ name: basename(file), ext: 'orrery' }, async (temp) => {
          await lock(file, temp, basename(file), password, ctx.signal, (f) => say(f * 0.6))
          // Opened again at once, because a locked file that cannot be opened is a lost file.
          const check = join(ctx.tempDir, `check-${randomUUID()}`)
          try { await unlock(temp, check, password, ctx.signal, (f) => say(0.6 + f * 0.4)) } finally { await rm(check, { force: true }) }
        }))
      }
      // The name is inside, so the contents come out under a plain name first.
      const plain = join(ctx.tempDir, `plain-${randomUUID()}`)
      try {
        const name = await unlock(file, plain, password, ctx.signal, say)
        const ext = extname(name).slice(1)
        const same = ext !== '' && ext.toLowerCase() === ext.toLowerCase().replace(/[^a-z0-9]/g, '')
        // A file of nothing is still a file, and must come back as one.
        await ctx.output({ name: same ? name.slice(0, -ext.length - 1) : name, ext: same ? ext : '', empty: true }, (temp) => rename(plain, temp).catch(() => copyFile(plain, temp)))
      } finally { await rm(plain, { force: true }) }
    })
  }
})
