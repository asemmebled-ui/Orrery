import { useCallback, useDeferredValue, useMemo, useRef } from 'react'
import type { FileInfo } from '../../shared/ipc'
import { Check, Segmented } from '../../renderer/components/controls'
import { TextPane } from '../../renderer/components/Text'
import { JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useDraft, useTextFiles } from '../../renderer/lib/drafts'
import { useUi } from '../../renderer/lib/store'
import { convert, DataError, guess, type Format } from './data'
import tool from './manifest'

const NAME: Record<Format, string> = { json: 'JSON', yaml: 'YAML', csv: 'CSV', xml: 'XML' }
const LIST = Object.entries(NAME) as [Format, string][]
export default function Formatter() {
  const { job, start } = useTool(tool)
  const [text, setText] = useDraft('data:text', '')
  const [name, setName] = useDraft('data:name', '')
  const [given, setGiven] = useDraft<Format | 'auto'>('data:from', 'auto')
  const [to, setTo] = useDraft<Format | 'same'>('data:to', 'same')
  const [c, setC] = useDraft('data:choices', FIRST)
  const field = useRef<HTMLTextAreaElement>(null)
  const take = useCallback((t: string, f: FileInfo) => { setText(t); setName(f.name.replace(/\.[^.]+$/, '')); setGiven(({ json: 'json', yaml: 'yaml', yml: 'yaml', csv: 'csv', xml: 'xml' } as const)[f.ext as 'json'] ?? 'auto') }, [setText, setName, setGiven])
  useTextFiles(tool, take)
  const late = useDeferredValue(text)
  const from = given === 'auto' ? guess(late) : given
  const target = to === 'same' ? from : to
  const got = useMemo(() => { if (!late.trim()) return null; try { return { text: convert(late, from, target, c) } } catch (e) { return { error: e instanceof DataError ? e : new DataError('This could not be read') } } }, [late, from, target, c])
  const error = got && 'error' in got ? got.error : null
  const result = got && 'text' in got ? got.text! : ''
  const jump = (): void => {
    const t = field.current
    if (!t || !error?.line) return
    const lines = text.split('\n')
    const start = lines.slice(0, error.line - 1).reduce((n, l) => n + l.length + 1, 0) + Math.max(0, (error.column ?? 1) - 1)
    t.focus()
    t.setSelectionRange(start, Math.min(text.length, start + 1))
    t.scrollTop = Math.max(0, (error.line - 6) * (t.scrollHeight / Math.max(1, lines.length)))
  }

  return (
    <ToolFrame
      tool={tool}
      action={{ label: `Save as ${NAME[target]}`, disabled: !result || job?.status === 'running', why: !text.trim() ? 'Paste some data first.' : error ? 'Fix the problem first.' : undefined, run: () => void start({ name: name || 'Data', ext: target, text: result }, []) }}
      settings={
        <>
          <div className="field"><span className="label">What this is</span><select className="input" aria-label="What this is" value={given} onChange={(e) => setGiven(e.target.value as Format | 'auto')}><option value="auto">{text.trim() ? `Worked out: ${NAME[from]}` : 'Work it out'}</option>{LIST.map(([f, n]) => <option key={f} value={f}>{n}</option>)}</select></div>
          <div className="field"><span className="label">Turn it into</span><Segmented label="Turn it into" value={target} onChange={(f) => setTo(f === from ? 'same' : f)} options={LIST} /></div>
          {target !== 'csv' && <div className="field"><span className="label">Step in by</span><Segmented label="Step in by" value={c.small ? 'none' : String(c.indent)} onChange={(v) => setC((x) => (v === 'none' ? { ...x, small: true } : { ...x, small: false, indent: v === 'tab' ? 'tab' : (Number(v) as 2 | 4) }))} options={target === 'yaml' ? [['2', '2'], ['4', '4']] : [['2', '2'], ['4', '4'], ['tab', 'Tab'], ['none', 'Pack']]} /></div>}
          <Check checked={c.sort} onChange={(sort) => setC((x) => ({ ...x, sort }))}>Sort names A to Z</Check>
          {target === 'csv' && from !== 'csv' && <p className="aside">Values inside values get names with dots, such as address.city.</p>}
          <div><button className="btn small" onClick={() => void pickInto(tool)}>Open a file</button></div>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} again="Back" /> : (
        <>
          <div className="panes"><TextPane ref={field} label="Your data" value={text} onChange={setText} bad={error !== null} placeholder="Paste JSON, YAML, CSV or XML" autoFocus /><TextPane label={NAME[target]} value={result} copy placeholder={text.trim() ? '' : 'The result appears here'} /></div>
          <p className="verdict-line" role="status" data-tone={error ? 'bad' : got ? 'good' : ''}>{error ? <>{error.message}.{error.line !== null && <button className="btn small" onClick={jump}>Line {error.line}{error.column !== null && `, position ${error.column}`}</button>}</> : got ? `Valid ${NAME[from]}.` : ''}</p>
        </>
      )}
    </ToolFrame>
  )
}
const FIRST: { indent: 2 | 4 | 'tab'; sort: boolean; small: boolean } = { indent: 2, sort: false, small: false }
