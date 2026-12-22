import { useRef, useState } from 'react'
import { plural } from '../../shared/format'
import { expand, parsePages, writePages } from '../../shared/pages'
import { Check, Field, NumberField, Segmented } from '../../renderer/components/controls'
import { PageCanvas, PdfStage, pdfWhy } from '../../renderer/components/PdfPages'
import { ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePdf } from '../../renderer/lib/pdfs'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'

export default function Split() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const pdf = usePdf(current)
  const count = pdf.doc?.numPages ?? 0
  const [mode, setMode] = useState<'pages' | 'every'>('pages')
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [each, setEach] = useState(false)
  const [every, setEvery] = useState<number | null>(1)
  const last = useRef(1)
  const text = (current && chosen[current.path]) ?? ''
  const setText = (t: string): void => { if (current) setChosen((all) => ({ ...all, [current.path]: t })) }
  const list = count && text.trim() ? parsePages(text, count) : null
  const on = new Set(list?.ranges ? expand(list.ranges) : [])
  const parts = mode === 'every' ? Math.ceil(count / (every ?? 1)) : each ? (list?.ranges?.length ?? 0) : 1

  const press = (page: number, shift: boolean): void => {
    const next = new Set(on)
    const group = shift ? expand([[Math.min(last.current, page), Math.max(last.current, page)]]) : [page]
    const add = shift || !on.has(page)
    for (const p of group) if (add) next.add(p); else next.delete(p)
    last.current = page
    setText(writePages([...next]))
  }
  const why = pdfWhy(current, pdf) ?? (mode === 'pages' ? (!text.trim() ? 'Click the pages you want, or type them.' : list?.problem ?? undefined) : !every ? 'Enter how many pages each file gets.' : parts < 2 ? 'That would leave everything in one file.' : undefined)
  return (
    <ToolFrame
      tool={tool}
      action={{
        label: mode === 'pages' && !each ? (on.size ? `Take out ${plural(on.size, 'page')}` : 'Take out pages') : parts > 1 ? `Make ${plural(parts, 'PDF')}` : 'Split', disabled: busy || why !== undefined, why,
        run: () => void start(mode === 'pages' ? { mode, pages: text, each } : { mode, every }, [current!])
      }}
      settings={
        <>
          <Segmented label="How to split" value={mode} onChange={setMode} options={[['pages', 'Chosen pages'], ['every', 'Every few pages']]} />
          {mode === 'pages' ? (
            <>
              <Field label="Pages" hint={text.trim() && list?.problem ? list.problem : 'For example 1-3, 5, 8-'}>
                {(id) => <input id={id} className="input mono" spellCheck={false} autoComplete="off" aria-invalid={Boolean(text.trim() && list?.problem)} value={text} onChange={(e) => setText(e.target.value)} />}
              </Field>
              <div className="setting-row"><button className="btn small" disabled={!count} onClick={() => setText(`1-${count}`)}>All</button><button className="btn small" disabled={!count} onClick={() => setText(writePages(expand([[1, count]]).filter((p) => !on.has(p))))}>Invert</button><button className="btn small" disabled={!text} onClick={() => setText('')}>None</button></div>
              <Check checked={each} onChange={setEach} note="1-3, 5 makes two PDFs.">One PDF for each range</Check>
            </>
          ) : <NumberField label="Pages in each PDF" value={every} max={10000} onChange={setEvery} />}
          <p className="aside">{mode === 'pages' ? 'Click a page to choose it. Hold Shift to choose a run of pages.' : 'The last PDF holds whatever is left.'} Bookmarks are not carried over.</p>
        </>
      }
    >
      <PdfStage tool={tool} title="Add a PDF to split" job={job} files={files} current={current} pdf={pdf}>
        <ul className="page-grid" aria-label="Page pictures">
          {pdf.doc && Array.from({ length: count }, (_, i) => {
            const part = Math.floor(i / (every ?? 1))
            return (
              <li key={i}>
                {mode === 'pages' ? (
                  <button className="tile" aria-pressed={on.has(i + 1)} aria-label={`Page ${i + 1}`} onClick={(e) => press(i + 1, e.shiftKey)}><PageCanvas doc={pdf.doc!} page={i + 1} width={124} fill /><span className="mono">{i + 1}</span></button>
                ) : <div className="tile" data-band={part % 2}><PageCanvas doc={pdf.doc!} page={i + 1} width={124} fill /><span className="mono">{i + 1}<small> PDF {part + 1}</small></span></div>}
              </li>
            )
          })}
        </ul>
      </PdfStage>
    </ToolFrame>
  )
}
