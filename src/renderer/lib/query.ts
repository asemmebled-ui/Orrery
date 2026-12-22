import { useEffect, useId, useState } from 'react'
import type { FileInfo, JobError } from '../../shared/ipc'
import { call } from './store'

export interface Answer<T> {
  loading: boolean
  /** The latest answer. While loading, this is still the one before. */
  data: T | undefined
  files: FileInfo[]
  error: JobError | null
}

/** Asks a tool's backend a quick question and keeps the newest answer. Pass null to ask nothing. */
export function useQuery<T>(toolId: string, name: string, input: object | null, delay = 0): Answer<T> {
  const id = useId()
  const wanted = input ? JSON.stringify(input) : null
  const [got, setGot] = useState<{ key: string | null; data?: T; files: FileInfo[]; error: JobError | null }>({ key: null, files: [], error: null })
  useEffect(() => {
    if (wanted === null) return
    let stale = false
    const timer = setTimeout(() => {
      void call('tool:query', { toolId, name, input: JSON.parse(wanted) as unknown, key: `${toolId}:${name}:${id}` }).then((r) => {
        if (stale || r?.state === 'superseded') return
        if (r?.state === 'ok') setGot({ key: wanted, data: r.data as T, files: r.files, error: null })
        else setGot({ key: wanted, files: [], error: r ?? { message: 'Something went wrong.', hint: 'Try again.', detail: '' } })
      })
    }, delay)
    return () => { stale = true; clearTimeout(timer) }
  }, [toolId, name, wanted, delay, id])
  if (wanted === null) return { loading: false, data: undefined, files: [], error: null }
  return { loading: got.key !== wanted, data: got.data, files: got.files, error: got.key === wanted ? got.error : null }
}
