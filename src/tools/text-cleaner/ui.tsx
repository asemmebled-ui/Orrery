import { useCallback, useDeferredValue, useMemo } from 'react'
import type { FileInfo } from '../../shared/ipc'
import { TextPane } from '../../renderer/components/Text'
import { JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { copyText, useDraft, useTextFiles } from '../../renderer/lib/drafts'
import { useUi } from '../../renderer/lib/store'
import { act, ACTIONS, count } from './clean'
import tool from './manifest'

const EMPTY: string[] = []
export default function Cleaner() {
  const { job, start } = useTool(tool)
  const [text, setText] = useDraft('cleaner:text', '')
  const [name, setName] = useDraft('cleaner:name', '')
  const [past, setPast] = useDraft<string[]>('cleaner:past', EMPTY)
  const take = useCallback((t: string, f: FileInfo) => { setText(t); setPast([]); setName(f.name.replace(/\.[^.]+$/, '')) }, [setText, setPast, setName])
  useTextFiles(tool, take)
  const late = useDeferredValue(text)
  const n = useMemo(() => count(late), [late])
  const run = (id: string): void => { const next = act(id, text); if (next === text) return useUi.getState().notify('That changes nothing here.'); setPast((p) => [...p.slice(-49), text]); setText(next) }
  const time = n.minutes < 0.5 ? (n.words ? 'Under a minute' : '') : `About ${Math.round(n.minutes)} min`
  return (
    <ToolFrame
      tool={tool} action={{ label: 'Copy the text', disabled: !text, why: text ? undefined : 'Write or paste something first.', run: () => void copyText(text, 'Text copied') }}
      settings={
        <>
          {ACTIONS.map((g) => <div className="field" key={g.group}><span className="label">{g.group}</span><div className="chips">{g.list.map((a) => <button key={a.id} className="btn small" title={a.about} disabled={!text} onClick={() => run(a.id)}>{a.name}</button>)}</div></div>)}
          <div className="chips"><button className="btn small" disabled={!past.length} onClick={() => { setText(past.at(-1)!); setPast(past.slice(0, -1)) }}>Undo</button><button className="btn small" onClick={() => void pickInto(tool)}>Open a file</button><button className="btn small" disabled={!text || job?.status === 'running'} onClick={() => void start({ name: `${name || 'Text'}-clean`, ext: 'txt', text }, [])}>Save as a file</button></div>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} again="Back" /> : (
        <>
          <div className="panes"><TextPane label="Text" value={text} onChange={setText} mono={false} placeholder="Write or paste here" autoFocus /></div>
          <dl className="ledger counts" aria-live="polite">
            <div><dt>Words</dt><dd className="mono">{n.words.toLocaleString()}</dd></div><div><dt>Characters</dt><dd className="mono">{n.letters.toLocaleString()}</dd></div><div><dt>Without spaces</dt><dd className="mono">{n.noSpaces.toLocaleString()}</dd></div>
            <div><dt>Lines</dt><dd className="mono">{n.lines.toLocaleString()}</dd></div><div><dt>Sentences</dt><dd className="mono">{n.sentences.toLocaleString()}</dd></div><div><dt>Reading time</dt><dd>{time}</dd></div>
          </dl>
        </>
      )}
    </ToolFrame>
  )
}
