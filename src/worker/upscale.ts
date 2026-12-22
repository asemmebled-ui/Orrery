import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { lstat, readdir, rm, rmdir, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import sharp, { type Sharp, type Stats } from 'sharp'
import { UserError, type BaseContext } from '../shared/backend'
import { modelsDir } from './models'

export type Subject = 'photo' | 'drawing'

/** Reads the program's own words. It can report a problem and still end normally. */
export function whyNot(text: string): UserError {
  if (/invalid gpu|vkCreateInstance|vkEnumerate|no vulkan|vulkan-1|find_default_vulkan/i.test(text)) return new UserError('This needs a graphics card with Vulkan, and none was found.', 'Update your graphics driver, then try again. Most graphics from the last ten years will work.', text)
  if (/vkAllocateMemory|out of (?:device )?memory|vkQueueSubmit|vkWaitForFences/i.test(text)) return new UserError('The graphics card ran out of memory.', 'Close games and other heavy programs, then try again.', text)
  return new UserError('The picture could not be enlarged.', 'Try again. Updating your graphics driver can also help.', text)
}

/**
 * The program crashes on folders with, say, Japanese in their name, which a Windows user name can cause.
 * A link with a plain name leads it to the same folder, so the pictures themselves stay where they are.
 */
async function plainDoor(dir: string): Promise<{ path: string; close: () => Promise<void> }> {
  if (/^[\x20-\x7e]+$/.test(dir)) return { path: dir, close: async () => {} }
  const lobby = process.env['ProgramData'] ?? 'C:\\ProgramData'
  // Links left by a process that was ended midway. Only links are ever removed, never folders.
  for (const name of await readdir(lobby).catch(() => [] as string[])) {
    const pid = Number(/^orrery-door-(\d+)-/.exec(name)?.[1])
    if (!pid || pid === process.pid) continue
    try { process.kill(pid, 0) } catch { if ((await lstat(join(lobby, name)).catch(() => null))?.isSymbolicLink()) await rmdir(join(lobby, name)).catch(() => {}) }
  }
  const door = join(lobby, `orrery-door-${process.pid}-${randomUUID()}`)
  await symlink(dir, door, 'junction')
  // Removes the link and never what it leads to.
  return { path: door, close: () => rmdir(door).catch(() => {}) }
}

/** Enlarges four times. The caller scales down from there. Returns a PNG in the scratch folder. */
export async function enlarge(ctx: BaseContext, picture: Sharp, subject: Subject, progress: (share: number) => void): Promise<string> {
  const [small, big] = [`small-${randomUUID()}.png`, `large-${randomUUID()}.png`]
  const [from, to] = [join(ctx.tempDir, small), join(ctx.tempDir, big)]
  const door = await plainDoor(ctx.tempDir)
  try {
    await picture.toColourspace('srgb').png({ compressionLevel: 1 }).toFile(from)
    const r = await ctx.spawn('realesrgan', ['-i', join(door.path, small), '-o', join(door.path, big), '-m', 'models', '-n', subject === 'photo' ? 'realesrgan-x4plus' : 'realesrgan-x4plus-anime', '-s', '4', '-f', 'png'], {
      cwd: join(modelsDir(ctx.userBinDir), 'upscale'),
      onLine: (line) => { const m = /^\s*([\d.,]+)%/.exec(line); if (m) progress(Number(m[1]!.replace(',', '.')) / 100) }
    })
    if (r.code !== 0 || !existsSync(to)) throw whyNot(`${r.stderr}\n${r.stdout}`.trim())
    // It has been known to write black pictures when a driver misbehaves.
    const [was, now] = await Promise.all([from, to].map((f) => sharp(f, { limitInputPixels: false }).flatten({ background: '#808080' }).stats()))
    const light = (s: Stats): number => s.channels.reduce((n, c) => n + c.mean, 0) / s.channels.length
    if (light(was!) > 12 && light(now!) < 2) { await rm(to, { force: true }); throw whyNot('The result was completely black.') }
    return to
  } finally {
    await door.close()
    await rm(from, { force: true }).catch(() => {})
  }
}
