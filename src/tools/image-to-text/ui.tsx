import { useState } from 'react'
import { plural } from '../../shared/format'
import type { Reading } from '../../shared/ocr'
import { Check } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { copyText, summary, WordBoxes } from '../../renderer/components/Words'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'

export default function ToText() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const preview = usePreview(tool.id, current)
  const got = useQuery<Reading>(tool.id, 'read', current && !job ? { path: current.path } : null)
  const [join, setJoin] = useState(false)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const result = got.loading ? undefined : got.data
  const text = (current && edits[current.path]) ?? result?.text ?? ''
  return (
    <ToolFrame
      tool={tool}
      action={{ label: 'Copy the text', disabled: !text.trim(), why: !current ? 'Add a picture first, or paste a screenshot.' : got.loading ? 'Reading the picture.' : 'There is no text to copy.', run: () => void copyText(text) }}
      settings={
        <>
          <div className="field grow">
            <label className="label" htmlFor="found">{got.loading && current ? 'Reading' : 'What it says'}</label>
            <textarea id="found" className="input found" spellCheck={false} disabled={!result} placeholder={current ? '' : 'The words appear here. You can correct them before copying.'} value={text} onChange={(e) => { if (current) setEdits((all) => ({ ...all, [current.path]: e.target.value })) }} />
          </div>
          {files.length > 1 && <Check checked={join} onChange={setJoin}>Put all of them in one text file</Check>}
          <div><button className="btn small" disabled={!files.length || busy} onClick={() => void start({ join: join && files.length > 1, texts: files.map((f) => edits[f.path] ?? null) })}><Icon path={GLYPH.folder} size={14} />{files.length > 1 ? `Save the text of ${files.length} pictures` : 'Save as a text file'}</button></div>
          <p className="aside">Reads printed English, on this PC. Handwriting does not work well.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Paste a screenshot or add a picture" /> : (
        <>
          <div className="plate">
            {got.error ? <div className="outcome"><h2 className="display">{got.error.message}</h2><p>{got.error.hint}</p></div> : (
              <>
                <div className="picture"><div className="overlaid">{preview.url && <img src={preview.url} alt={current.name} />}{result && result.lines.length > 0 && <WordBoxes reading={result} />}</div></div>
                <dl className="ledger" aria-live="polite">
                  <div><dt>Found</dt><dd className="mono">{summary(result, got.loading)}</dd></div>
                  <div><dt>Lines</dt><dd className="mono">{result ? plural(result.lines.length, 'line') : ''}</dd></div>
                </dl>
              </>
            )}
          </div>
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
