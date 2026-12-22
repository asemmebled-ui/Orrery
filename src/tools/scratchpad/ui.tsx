import { useCallback, useEffect, useRef, useState } from 'react'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { TextPane } from '../../renderer/components/Text'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { copyText, useDraft, useTextFiles } from '../../renderer/lib/drafts'
import { call } from '../../renderer/lib/store'
import tool from './manifest'

interface Note { id: string; text: string; at: number }
const WAIT = 350
const titleOf = (t: string): string => t.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').trim().slice(0, 80) || 'Empty note'

export default function Scratchpad() {
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [open, setOpen] = useDraft<string | null>('notes:open', null)
  const [find, setFind] = useState('')
  const [state, setState] = useState<'saved' | 'waiting' | 'failed'>('saved')
  const waiting = useRef<{ id: string; text: string; timer: ReturnType<typeof setTimeout> } | null>(null)
  const flush = useCallback(async (): Promise<void> => {
    const w = waiting.current
    if (!w) return
    clearTimeout(w.timer)
    waiting.current = null
    try { await window.orrery.call('notes:save', { id: w.id, text: w.text }); if (!waiting.current) setState('saved') } catch { setState('failed') }
  }, [])
  useEffect(() => {
    void call('notes:list').then((l) => setNotes(l ?? []))
    // Whatever way the note is left, the last words go with it.
    const now = (): void => void flush()
    window.addEventListener('pagehide', now)
    window.addEventListener('blur', now)
    return () => { now(); window.removeEventListener('pagehide', now); window.removeEventListener('blur', now) }
  }, [flush])
  const current = notes?.find((n) => n.id === open) ?? notes?.[0]
  const write = (id: string, text: string): void => {
    if (waiting.current && waiting.current.id !== id) void flush()
    if (waiting.current) clearTimeout(waiting.current.timer)
    waiting.current = { id, text, timer: setTimeout(() => void flush(), WAIT) }
    setState('waiting')
  }
  const change = (text: string): void => {
    const id = current?.id ?? crypto.randomUUID()
    setOpen(id)
    setNotes((all) => (all?.some((n) => n.id === id) ? all.map((n) => (n.id === id ? { ...n, text, at: Date.now() } : n)) : [{ id, text, at: Date.now() }, ...(all ?? [])]))
    write(id, text)
  }
  const add = useCallback((text: string): void => { const id = crypto.randomUUID(); void flush(); setNotes((all) => [{ id, text, at: Date.now() }, ...(all ?? [])]); setOpen(id); if (text) void call('notes:save', { id, text }) }, [flush, setOpen])
  useTextFiles(tool, add)
  const remove = async (n: Note): Promise<void> => { await flush(); if (await call('notes:remove', n.id)) setNotes((all) => (all ?? []).filter((x) => x.id !== n.id)) }
  const shown = (notes ?? []).filter((n) => n.text.toLowerCase().includes(find.trim().toLowerCase()))
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: 'New note', run: () => { setFind(''); if (!current || current.text.trim()) add('') } }}
      settings={
        <>
          {(notes?.length ?? 0) > 5 && <input className="input" type="search" aria-label="Find in your notes" placeholder="Find in your notes" value={find} onChange={(e) => setFind(e.target.value)} />}
          <ul className="notes" aria-label="Notes">
            {shown.map((n) => <li key={n.id} data-on={n.id === current?.id}><button onClick={() => { void flush(); setOpen(n.id) }}><span className="truncate">{titleOf(n.text)}</span><small>{new Date(n.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></button><button className="icon-btn" aria-label={`Remove ${titleOf(n.text)}`} title="Remove" onClick={() => void remove(n)}><Icon path={GLYPH.close} size={14} /></button></li>)}
            {notes && !shown.length && <li className="dim">{notes.length ? 'No note has that in it.' : 'No notes yet. Start writing.'}</li>}
          </ul>
        </>
      }
    >
      {notes && <div className="panes"><TextPane key={current?.id ?? 'first'} label={state === 'failed' ? 'This could not be saved. Copy your text before you leave.' : state === 'waiting' ? 'Saving' : 'Saved'} bad={state === 'failed'} mono={false} autoFocus value={current?.text ?? ''} onChange={change} placeholder="Write anything. It saves itself." extra={<button className="btn quiet small" disabled={!current?.text} onClick={() => void copyText(current!.text)}><Icon path={GLYPH.copy} size={14} />Copy</button>} /></div>}
    </ToolFrame>
  )
}
