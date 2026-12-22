import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MODELS, type ModelId, type ModelState } from '../shared/models'

function weigh(path: string): number {
  try {
    const s = statSync(path)
    return s.isDirectory() ? readdirSync(path).reduce((n, f) => n + weigh(join(path, f)), 0) : s.size
  } catch {
    return 0 // Being replaced right now.
  }
}

/** A model's folder and its unfinished download, whichever exist. */
export const modelPaths = (dir: string, id: ModelId): string[] => [join(dir, id), join(dir, `${id}.part`)].filter((p) => existsSync(p))

export const modelStates = (dir: string): ModelState[] =>
  (Object.keys(MODELS) as ModelId[]).map((id) => ({ id, ready: existsSync(join(dir, id, 'ready.json')), used: modelPaths(dir, id).reduce((n, p) => n + weigh(p), 0) }))
