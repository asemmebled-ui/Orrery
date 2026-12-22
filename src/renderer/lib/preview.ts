import type { FileInfo } from '../../shared/ipc'
import { SHOWS_DIRECTLY } from '../../shared/images'
import { useQuery } from './query'

/** An address the interface can show, for any supported picture. Formats Chromium cannot read are converted first. */
export function usePreview(toolId: string, file: FileInfo | undefined): { url: string | null; size: { width: number; height: number } | null; problem: string | null } {
  const direct = !file || SHOWS_DIRECTLY.includes(file.ext)
  const got = useQuery<{ width: number; height: number }>(toolId, 'preview', direct ? null : { path: file.path })
  if (!file) return { url: null, size: null, problem: null }
  if (direct) return { url: file.url, size: null, problem: null }
  const ready = !got.loading && got.data
  return { url: ready ? (got.files[0]?.url ?? null) : null, size: ready ? got.data! : null, problem: got.error?.message ?? null }
}
