import { create } from 'zustand'
import { useCallback, useEffect } from 'react'
import { decode } from '../../shared/subs'
import type { ToolManifest } from '../../shared/manifest'
import type { FileInfo } from '../../shared/ipc'
import { useUi } from './store'

/** What was typed into a tool stays until the app closes, so leaving a tool never loses it. Nothing here is written to disk. */
const useDrafts = create<Record<string, unknown>>(() => ({}))
export function useDraft<T>(key: string, first: T): [T, (v: T | ((old: T) => T)) => void] {
  const value = useDrafts((s) => (key in s ? (s[key] as T) : first))
  const set = useCallback((v: T | ((old: T) => T)) => useDrafts.setState((s) => ({ [key]: typeof v === 'function' ? (v as (old: T) => T)(key in s ? (s[key] as T) : first) : v })), [key, first])
  return [value, set]
}
export async function copyText(text: string, what = 'Copied'): Promise<void> {
  try { await navigator.clipboard.writeText(text); useUi.getState().notify(`${what}.`) } catch { useUi.getState().notify('Windows would not let Orrery copy that. Try again.', 'error') }
}
const MOST = 20_000_000
export async function readText(f: FileInfo): Promise<string | null> {
  if (f.size > MOST) { useUi.getState().notify(`${f.name} is too large to open as text here.`, 'error'); return null }
  const bytes = new Uint8Array(await (await fetch(f.url)).arrayBuffer())
  if (bytes.subarray(0, 4000).includes(0) && !(bytes[0] === 0xff || bytes[0] === 0xfe)) { useUi.getState().notify(`${f.name} does not hold text.`, 'error'); return null }
  return decode(bytes).replace(/^\uFEFF/, '')
}
/** Hands dropped text files to a tool that works on text, one after another. */
export function useTextFiles(tool: ToolManifest, onText: (text: string, file: FileInfo) => void): void {
  const files = useUi((s) => s.toolFiles[tool.id])
  useEffect(() => {
    if (!files?.length) return
    useUi.setState((s) => ({ toolFiles: { ...s.toolFiles, [tool.id]: [] } }))
    void (async () => { for (const f of files) { const t = await readText(f); if (t !== null) onText(t, f) } })()
  }, [files, tool.id, onText])
}
