import { useEffect, useState } from 'react'
import { plural } from '../../shared/format'
import { Check, Colour, Slider } from '../../renderer/components/controls'
import { Icon } from '../../renderer/components/Icon'
import { PageFit, PageStep, PdfStage, pdfWhy } from '../../renderer/components/PdfPages'
import { ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePdf } from '../../renderer/lib/pdfs'
import { useUi } from '../../renderer/lib/store'
import { Board, questionsOn, type Answers, type Question, type Style, type Tool } from './Board'
import tool from './manifest'
import type { Mark } from './options'
import { SignaturePad, type Seal } from './Signature'

interface Work { marks: Mark[]; past: Mark[][]; answers: Answers; /** When the marks last changed. */ when: number }
const NONE: Work = { marks: [], past: [], answers: {}, when: 0 }
const TOOLS: [Tool, string, string][] = [
  ['move', 'Select and fill', 'M6 3l12 9-5.5 1L10 19z M13 14l4 6'],
  ['highlight', 'Highlight', 'M4 20h16 M6 16l9-11 4 3-9 9H6z'],
  ['pen', 'Draw', 'M4 20c2-1 2-4 4-5l9-10 3 3L10 18c-2 1-4 1-6 2z'],
  ['text', 'Text', 'M5 6V4h14v2 M12 4v16 M9 20h6'],
  ['sign', 'Sign', 'M3 16c3-7 6-10 7-8s-4 8-2 8 3-5 5-5-1 4 1 4 2-2 4-2 M3 20h18']
]

export default function Annotate() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const pdf = usePdf(current)
  const [works, setWorks] = useState<Record<string, Work>>({})
  const [mode, setMode] = useState<Tool>('move')
  const [style, setStyle] = useState<Style>({ highlight: '#ffe25a', pen: '#c0392b', width: 2, ink: '#15181d', size: 12 })
  const [seal, setSeal] = useState<Seal | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [at, setAt] = useState<{ path?: string; page: number }>({ page: 1 })
  const [wide, setWide] = useState(false)
  const [flatten, setFlatten] = useState(false)
  const [form, setForm] = useState<{ of: string; list: Question[] }>({ of: '', list: [] })
  const page = at.path === current?.path ? at.page : 1
  const work = (current && works[current.path]) ?? NONE
  const change = (next: (w: Work) => Work): void => { if (current) setWorks((all) => ({ ...all, [current.path]: next(all[current.path] ?? NONE) })) }
  const onMarks = (marks: Mark[]): void => {
    const when = Date.now()
    // One drag or one slider movement is one step to undo.
    change((w) => {
      const same = marks.length === w.marks.length
      return { ...w, marks, when: same ? when : 0, past: same && when - w.when < 700 ? w.past : [...w.past.slice(-80), w.marks] }
    })
  }
  const undo = (): void => { setChosen(null); change((w) => ({ ...w, marks: w.past.at(-1) ?? w.marks, past: w.past.slice(0, -1), when: 0 })) }

  const key = `${current?.url ?? ''}#${page}`
  useEffect(() => {
    if (!pdf.doc) return
    let gone = false
    questionsOn(pdf.doc, page).then((list) => { if (!gone) setForm({ of: key, list }) }, () => {})
    return () => { gone = true }
  }, [pdf.doc, page, key])
  const questions = form.of === key ? form.list : []

  const answered = Object.keys(work.answers).length
  const nothing = !work.marks.length && !answered
  const why = pdfWhy(current, pdf) ?? (nothing ? 'Mark a page or fill in a form first.' : undefined)
  const set = (patch: Partial<Style>): void => setStyle((s) => ({ ...s, ...patch }))
  const mark = chosen !== null ? work.marks[chosen] : undefined
  const edit = (patch: Partial<Mark>): void => { if (chosen !== null) onMarks(work.marks.map((m, i) => (i === chosen ? ({ ...m, ...patch } as Mark) : m))) }
  const pick = (t: Tool): void => { setMode(t); setChosen(null) }
  const go = (p: number): void => { setChosen(null); setAt({ path: current?.path, page: p }) }

  return (
    <ToolFrame
      tool={tool}
      action={{ label: 'Save a copy', disabled: busy || why !== undefined, why, run: () => void start({ marks: work.marks, answers: work.answers, flatten }, [current!]) }}
      settings={
        <>
          {mode === 'highlight' && (
            <>
              <Colour label="Highlighter" value={style.highlight} onChange={(highlight) => set({ highlight })} />
              <p className="aside">Drag across words to highlight them. On a scan or a picture, drag a box instead.</p>
            </>
          )}
          {mode === 'pen' && (
            <>
              <Colour label="Pen" value={style.pen} onChange={(pen) => set({ pen })} />
              <Slider label="Thickness" unit=" pt" min={0.5} max={20} step={0.5} decimals={1} value={style.width} onChange={(width) => set({ width })} onReset={() => set({ width: 2 })} />
            </>
          )}
          {mode === 'text' && (
            <>
              <Colour label="Text colour" value={style.ink} onChange={(ink) => set({ ink })} />
              <Slider label="Size" unit=" pt" min={6} max={72} value={style.size} onChange={(size) => set({ size })} onReset={() => set({ size: 12 })} />
              <p className="aside">Click the page and type. Press Esc or click away when you are done.</p>
            </>
          )}
          {/* Kept on the page while another tool is in use, so a signature is not lost. */}
          <div className="sign-tool" hidden={mode !== 'sign'}>
            <SignaturePad onSeal={setSeal} />
            <p className="aside">{seal ? 'Now click the page where it should go.' : 'Make a signature, then click the page where it should go.'} It is forgotten when you leave this tool.</p>
            <p className="aside">This is a picture of a signature. It is not a certificate that proves who signed.</p>
          </div>
          {mode === 'move' && mark && (
            <>
              <span className="legend">{mark.kind === 'text' ? 'Chosen text' : mark.kind === 'pen' ? 'Chosen drawing' : mark.kind === 'highlight' ? 'Chosen highlight' : 'Chosen signature'}</span>
              {mark.kind !== 'picture' && <Colour label="Colour" value={mark.colour} onChange={(colour) => edit({ colour })} />}
              {mark.kind === 'text' && <Slider label="Size" unit=" pt" min={6} max={72} value={Math.round(mark.size)} onChange={(size) => edit({ size })} />}
              <div><button className="btn small" onClick={() => { onMarks(work.marks.filter((_, i) => i !== chosen)); setChosen(null) }}>Delete it</button></div>
              <p className="aside">Drag it, or nudge it with the arrow keys. {mark.kind === 'text' ? 'Double-click to change the words.' : mark.kind === 'picture' ? 'Drag the corner to resize it.' : ''}</p>
            </>
          )}
          {mode === 'move' && !mark && <p className="aside">{questions.length ? `This page has ${plural(questions.length, 'form box', 'form boxes')}. Click one to fill it in.` : 'Pick a tool above the page, or click a mark to change it.'}</p>}
          {(answered > 0 || questions.length > 0) && <Check checked={flatten} onChange={setFlatten} note="Answers become part of the page.">Lock the form when saving</Check>}
          {work.marks.length > 0 && <p className="aside">{plural(work.marks.length, 'mark')} so far.</p>}
        </>
      }
    >
      <PdfStage tool={tool} title="Add a PDF to mark or sign" job={job} files={files} current={current} pdf={pdf}>
        <div className="reader-bar" role="toolbar" aria-label="Marking tools">
          {TOOLS.map(([id, name, icon]) => <button key={id} className="btn quiet small" aria-pressed={mode === id} onClick={() => pick(id)}><Icon path={icon} size={17} />{name}</button>)}
          <span className="gap" />
          <button className="btn quiet small" aria-pressed={wide} onClick={() => setWide(!wide)}>Zoom to width</button>
          <button className="btn quiet small" disabled={!work.past.length} onClick={undo}>Undo</button>
        </div>
        <PageFit doc={pdf.doc} page={page} wide={wide}>
          {(size) => <Board key={key} doc={pdf.doc!} page={page} {...size} tool={mode} onTool={setMode} style={style} seal={seal} marks={work.marks} onMarks={onMarks} chosen={chosen} onChoose={setChosen} questions={questions} answers={work.answers} onAnswer={(name, value) => change((w) => ({ ...w, answers: { ...w.answers, [name]: value } }))} />}
        </PageFit>
        {pdf.doc && pdf.doc.numPages > 1 && <PageStep page={page} pages={pdf.doc.numPages} onPage={go} />}
      </PdfStage>
    </ToolFrame>
  )
}
