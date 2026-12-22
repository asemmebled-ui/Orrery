import { rmdir } from 'node:fs/promises'
import { basename } from 'node:path'
import { z } from 'zod'
import { UserError, type Backend, type BackendContext, type BaseContext } from '../shared/backend'
import type { FromWorker, QueryMessage, RunMessage } from '../shared/worker-protocol'
import { newFolder, writeOutput, writeTree } from './output'
import { binaryPath, runBinary } from './spawn'

const baseContext = (m: RunMessage | QueryMessage, signal: AbortSignal): BaseContext => ({
  signal,
  tempDir: m.tempDir,
  userBinDir: m.userBinDir,
  spawn: (binary, args, options) => runBinary(m, binary, args, signal, options),
  binaryPath: (binary) => binaryPath(m, binary)
})

export async function runQuery(backend: Backend, query: QueryMessage, send: (m: FromWorker) => void, signal: AbortSignal): Promise<void> {
  try {
    const ask = backend.queries?.[query.name]
    if (!ask) throw new Error(`No lookup called ${query.name}`)
    const answer = await ask(baseContext(query, signal), query.input)
    signal.throwIfAborted()
    send({ type: 'answer', data: answer.data ?? null, files: answer.files ?? [] })
  } catch (e) {
    if (signal.aborted) return send({ type: 'cancelled' })
    const err = toUserError(e)
    send({ type: 'failed', message: err.message, hint: err.hint, detail: err.detail })
  }
}

export async function runBackend(backend: Backend, job: RunMessage, send: (m: FromWorker) => void, signal: AbortSignal): Promise<void> {
  const folders: string[] = []
  const ctx: BackendContext<unknown> = {
    files: job.files,
    options: undefined,
    ...baseContext(job, signal),
    resumeDir: job.resumeDir,
    title: (text) => send({ type: 'title', text: text.slice(0, 300) }),
    progress: (fraction, note) => send({ type: 'progress', fraction: fraction === null ? null : Math.min(1, Math.max(0, fraction)), note }),
    warn: (file, message) => send({ type: 'warning', file: file.slice(0, 300), message }),
    folder: async (name) => {
      const path = await newFolder(job.outputDir, name)
      folders.push(path)
      return path
    },
    output: async (spec, write) => {
      if (spec.folder !== undefined && !folders.includes(spec.folder)) throw new Error('Files can only go into a folder this job made')
      return writeOutput(spec.folder ?? job.outputDir, spec, write, {
        reserved: (temp, final) => send({ type: 'reserved', temp, final }),
        committed: (final) => send({ type: 'committed', final }),
        released: (final) => send({ type: 'released', final })
      }, signal)
    },
    tree: (name, write) => writeTree(job.outputDir, name, write, {
      reserved: (temp, final) => send({ type: 'reserved', temp, final }),
      committed: (final) => send({ type: 'committed', final }),
      released: (final) => send({ type: 'released', final })
    }, signal),
    eachFile: async (run, parallel = 1) => {
      const total = job.files.length
      const errors: UserError[] = []
      let next = 0
      const lane = async (): Promise<void> => {
        while (next < total) {
          signal.throwIfAborted()
          const index = next++
          const file = job.files[index]!
          try {
            await run(file, index)
          } catch (e) {
            if (signal.aborted) throw signal.reason
            const err = toUserError(e)
            errors.push(err)
            if (total > 1) send({ type: 'warning', file: basename(file), message: [err.message, err.hint].filter(Boolean).join(' ') })
          }
        }
      }
      // Let every lane settle before reporting, so nothing is still writing afterwards.
      const settled = await Promise.allSettled(Array.from({ length: Math.min(parallel, total) }, lane))
      const stopped = settled.find((s) => s.status === 'rejected')
      if (stopped) throw stopped.reason
      if (errors.length === total && errors[0]) {
        if (total === 1) throw errors[0]
        throw new UserError(`None of the ${total} files could be processed.`, errors[0].message, errors.map((e) => e.detail || e.message).join('\n'))
      }
    }
  }
  try {
    ctx.options = backend.options.parse(job.options)
    const data = await backend.run(ctx)
    signal.throwIfAborted()
    send({ type: 'done', data: data ?? null })
  } catch (e) {
    // Only an empty folder can be removed this way.
    for (const f of folders) await rmdir(f).catch(() => {})
    if (signal.aborted) return send({ type: 'cancelled' })
    const err = toUserError(e)
    send({ type: 'failed', message: err.message, hint: err.hint, detail: err.detail })
  }
}

export function toUserError(e: unknown): UserError {
  if (e instanceof UserError) return e
  const detail = e instanceof Error ? (e.stack ?? e.message) : String(e)
  if (e instanceof z.ZodError) {
    return new UserError('One of the settings is not valid.', e.issues.map((i) => `${i.path.join('.') || 'Settings'}: ${i.message}`).join('. '), detail)
  }
  switch ((e as NodeJS.ErrnoException | null)?.code) {
    case 'ENOENT':
      return new UserError('The file is no longer there.', 'It may have been moved, renamed or deleted. Add it again.', detail)
    case 'EACCES':
    case 'EPERM':
    case 'EBUSY':
      return new UserError('Windows would not let Orrery read this file.', 'Close any program that has it open, then try again.', detail)
  }
  return new UserError('Something went wrong while processing this file.', 'Try again. If it keeps happening, the technical details below say what failed.', detail)
}
