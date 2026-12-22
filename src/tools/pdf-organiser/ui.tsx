import { useMemo, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { plural, shortenName } from '../../shared/format'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { PageCanvas } from '../../renderer/components/PdfPages'
import { moved, SortGrid } from '../../renderer/components/SortGrid'
import { EmptyWell, JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePdfs } from '../../renderer/lib/pdfs'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'

type Turn = 0 | 90 | 180 | 270
interface Leaf { key: string; /** Empty for a blank page. */ url: string; page: number; turn: Turn }
interface Sheets { leaves: Leaf[]; past: Leaf[][]; known: string[]; chosen: string[] }
let blanks = 0

export default function Organiser() {
  const { files, job, busy, start } = useTool(tool)
  const pdfs = usePdfs(files)
  const [s, setS] = useState<Sheets>({ leaves: [], past: [], known: [], chosen: [] })

  // Pages follow the files: new ones go after the last chosen page, and removed files take theirs along.
  const urls = files.map((f) => f.url)
  const fresh = files.filter((f) => !s.known.includes(f.url) && pdfs[f.url]?.doc)
  const gone = s.known.filter((u) => !urls.includes(u))
  if (fresh.length || gone.length) {
    const stays = gone.length === s.known.length ? [] : s.leaves.filter((l) => !gone.includes(l.url))
    const at = stays.findLastIndex((l) => s.chosen.includes(l.key))
    const added = fresh.flatMap((f) => Array.from({ length: pdfs[f.url]!.doc!.numPages }, (_, i): Leaf => ({ key: `${f.url}#${i + 1}`, url: f.url, page: i + 1, turn: 0 })))
    const leaves = [...stays]
    leaves.splice(at < 0 ? stays.length : at + 1, 0, ...added)
    setS({ leaves, past: [], known: [...s.known.filter((u) => !gone.includes(u)), ...fresh.map((f) => f.url)], chosen: s.chosen.filter((k) => stays.some((l) => l.key === k)) })
  }
  const { leaves, chosen } = s
  const change = (next: Leaf[], keep = chosen): void => setS((o) => ({ ...o, leaves: next, past: [...o.past.slice(-60), o.leaves], chosen: keep }))
  const turn = (by: 90 | 270): void => change(leaves.map((l) => (chosen.includes(l.key) ? { ...l, turn: ((l.turn + by) % 360) as Turn } : l)))
  const drop = (keys: string[]): void => change(leaves.filter((l) => !keys.includes(l.key)), [])
  const blank = (): void => {
    const next = [...leaves]
    const at = leaves.findLastIndex((l) => chosen.includes(l.key))
    next.splice(at < 0 ? leaves.length : at + 1, 0, { key: `blank-${++blanks}`, url: '', page: 1, turn: 0 })
    change(next)
  }
  const press = (leaf: Leaf, i: number, e: { shiftKey: boolean }): void => setS((o) => {
    const from = o.leaves.findIndex((l) => l.key === o.chosen.at(-1))
    if (e.shiftKey && from >= 0) return { ...o, chosen: [...new Set([...o.chosen, ...o.leaves.slice(Math.min(from, i), Math.max(from, i) + 1).map((l) => l.key)])] }
    return { ...o, chosen: o.chosen.includes(leaf.key) ? o.chosen.filter((k) => k !== leaf.key) : [...o.chosen, leaf.key] }
  })
  const bad = files.filter((f) => pdfs[f.url]?.problem)
  const letters = useMemo(() => Object.fromEntries(files.map((f, i) => [f.url, String.fromCharCode(65 + (i % 26))])), [files])
  const changed = leaves.length > 0 && (files.length > 1 || s.past.length > 0)

  const run = async (): Promise<void> => {
    // An empty page takes the size of the page before it.
    let size = { width: 595, height: 842 }
    const pages = []
    for (const l of leaves) {
      const doc: PDFDocumentProxy | null | undefined = pdfs[l.url]?.doc
      if (doc) {
        const p = await doc.getPage(l.page)
        const v = p.getViewport({ scale: 1 / p.userUnit, rotation: (p.rotate + l.turn) % 360 })
        size = { width: v.width, height: v.height }
      }
      pages.push({ file: l.url ? files.findIndex((f) => f.url === l.url) : null, page: l.page, turn: l.turn, ...(l.url ? {} : size) })
    }
    await start({ pages })
  }
  const none = !chosen.length
  return (
    <ToolFrame
      tool={tool}
      action={{
        label: leaves.length ? `Save ${plural(leaves.length, 'page')}` : 'Save', disabled: busy || !changed || bad.length > 0,
        why: !files.length ? 'Add a PDF first.' : bad.length ? `${shortenName(bad[0]!.name, 30)} cannot be used. Remove it from the list.` : leaves.length || !s.known.length ? 'Move, turn, delete or add a page first.' : 'Every page is deleted. Undo to bring them back.', run: () => void run()
      }}
      settings={
        <>
          <div className="field">
            <span className="label">{none ? 'Click pages to choose them' : `${plural(chosen.length, 'page')} chosen`}</span>
            <div className="turns">
              <button className="btn" disabled={none} aria-label="Turn left" title="Turn left" onClick={() => turn(270)}><Icon path="M5 9a8 8 0 1 1-1 6 M5 4v5h5" size={18} /></button>
              <button className="btn" disabled={none} aria-label="Turn right" title="Turn right" onClick={() => turn(90)}><Icon path="M19 9a8 8 0 1 0 1 6 M19 4v5h-5" size={18} /></button>
              <button className="btn" disabled={none} aria-label="Delete pages" title="Delete pages" onClick={() => drop(chosen)}><Icon path="M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6" size={18} /></button>
              <button className="btn" disabled={!s.past.length} aria-label="Undo" title="Undo" onClick={() => setS((o) => ({ ...o, leaves: o.past.at(-1)!, past: o.past.slice(0, -1) }))}><Icon path="M4 10h10a5 5 0 0 1 0 10h-4 M8 5 4 10l4 5" size={18} /></button>
            </div>
          </div>
          <div className="setting-row"><button className="btn small" disabled={!leaves.length} onClick={() => setS((o) => ({ ...o, chosen: o.chosen.length === o.leaves.length ? [] : o.leaves.map((l) => l.key) }))}>{chosen.length && chosen.length === leaves.length ? 'Choose none' : 'Choose all'}</button><button className="btn small" disabled={!leaves.length} onClick={() => change([...leaves].reverse())}>Reverse order</button></div>
          <div className="field">
            <span className="label">Insert {none ? 'at the end' : 'after the chosen page'}</span>
            <div className="setting-row"><button className="btn small" disabled={!leaves.length} onClick={blank}>Empty page</button><button className="btn small" disabled={!files.length} onClick={() => void pickInto(tool)}>Pages from a PDF</button></div>
          </div>
          <p className="aside">Drag a page to move it. With the keyboard, Space chooses a page, Ctrl with an arrow moves it, and Delete removes it. Bookmarks are not carried over.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add a PDF to organise" /> : (
        <>
          <div className="grid-scroll" onKeyDown={(e) => {
            const i = (e.target as HTMLElement).closest<HTMLElement>('[data-index]')?.dataset['index']
            if (e.key === 'Delete' && i) drop(chosen.length ? chosen : [leaves[Number(i)]!.key])
          }}>
            {bad.map((f) => <p className="verdict" data-tone="bad" key={f.url}>{shortenName(f.name, 50)} {pdfs[f.url]!.problem === 'locked' ? 'is locked. Unlock it first, then add the unlocked copy.' : 'could not be opened. It may be damaged.'}</p>)}
            <SortGrid
              items={leaves} label="Pages in order" tile={132} keyOf={(l) => l.key} pressed={(l) => chosen.includes(l.key)} onPress={press} onMove={(a, b) => change(moved(leaves, a, b))}
              nameOf={(l, i) => `${l.url ? `Page ${l.page}${files.length > 1 ? ` of ${files.find((f) => f.url === l.url)?.name ?? ''}` : ''}` : 'Empty page'}, now ${i + 1} of ${leaves.length}`}
            >
              {(l, i) => (
                <>
                  <span className="leaf" style={{ transform: `rotate(${l.turn}deg)` }}>{l.url && pdfs[l.url]?.doc ? <PageCanvas doc={pdfs[l.url]!.doc!} page={l.page} width={124} fill /> : <span className="blank" />}</span>
                  <span className="mono">{i + 1}{l.url ? <small> {files.length > 1 ? letters[l.url] : 'was '}{l.page}</small> : <small> empty</small>}</span>
                </>
              )}
            </SortGrid>
          </div>
          {files.length > 1 && <ul className="key">{files.map((f) => <li key={f.url}><b className="mono">{letters[f.url]}</b> <span className="truncate" title={f.path}>{shortenName(f.name, 30)}</span><button className="icon-btn" aria-label={`Remove ${f.name}`} title="Remove its pages" onClick={() => useUi.getState().removeToolFile(tool.id, f.path)}><Icon path={GLYPH.close} size={13} /></button></li>)}</ul>}
        </>
      )}
    </ToolFrame>
  )
}
