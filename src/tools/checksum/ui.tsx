import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { Field } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useUi } from '../../renderer/lib/store'
import { ALGORITHM_NAMES, ALGORITHMS, checksumData, readExpected } from './hash'
import tool from './manifest'

export default function ChecksumTool() {
  const { files, job, start } = useTool(tool)
  const [expected, setExpected] = useState('')
  const wanted = readExpected(expected)
  const results = job?.status === 'done' ? (checksumData.safeParse(job.data).data ?? []) : []
  const match = wanted && results.find((r) => r[wanted.algorithm] === wanted.value)
  const busy = job?.status === 'queued' || job?.status === 'running'
  const reset = (): void => useUi.getState().setToolJob(tool.id, null)

  const copy = async (text: string): Promise<void> => {
    await navigator.clipboard.writeText(text)
    useUi.getState().notify('Checksum copied.')
  }
  const verdict = !expected.trim() ? null
    : !wanted ? { tone: 'bad', text: 'That does not look like an MD5, SHA-1 or SHA-256 value.' }
    : !results.length ? { tone: '', text: `This is a ${ALGORITHM_NAMES[wanted.algorithm]} value. Work out the checksums to compare.` }
    : match ? { tone: 'good', text: `Match. ${match.path.split(/[\\/]/).pop()} is exactly the file this value was made from.` }
    : { tone: 'bad', text: 'No match. The file is different or damaged, so download it again before using it.' }

  return (
    <ToolFrame
      tool={tool} savesFiles={false}
      action={{ label: files.length ? `Check ${plural(files.length, 'file')}` : 'Check', disabled: !files.length || busy, why: files.length ? undefined : 'Add a file first.', run: () => void start({}) }}
      settings={
        <>
          <Field label="Compare with a published value" hint="Paste the checksum from the download page. The type is worked out for you.">
            {(id) => <textarea id={id} className="input mono" style={{ height: 92, padding: 10, resize: 'none' }} spellCheck={false} value={expected} onChange={(e) => setExpected(e.target.value)} />}
          </Field>
          {verdict && <p className="verdict" data-tone={verdict.tone} role="status">{verdict.text}</p>}
        </>
      }
    >
      {job && !results.length ? (
        <JobStage job={job} onReset={reset} again="Back" />
      ) : results.length ? (
        <div className="hashes">
          {results.map((r) => (
            <section key={r.path}>
              <h2 className="truncate" title={r.path}>{r.path.split(/[\\/]/).pop()} <span className="mono dim">{formatBytes(files.find((f) => f.path === r.path)?.size ?? 0)}</span></h2>
              <dl>
                {ALGORITHMS.map((a) => (
                  <div key={a} data-match={wanted?.algorithm === a && wanted.value === r[a]}>
                    <dt className="dim">{ALGORITHM_NAMES[a]}</dt>
                    <dd className="mono selectable">{r[a]}</dd>
                    <button className="icon-btn" aria-label={`Copy ${ALGORITHM_NAMES[a]}`} title="Copy" onClick={() => void copy(r[a])}><Icon path={GLYPH.copy} size={16} /></button>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          {job!.warnings.length > 0 && <div className="warnings">{job!.warnings.map((w, i) => <p key={i}><b>{w.file}</b>: {w.message}</p>)}</div>}
        </div>
      ) : !files.length ? (
        <EmptyWell tool={tool} title="Add files to check" />
      ) : (
        <div className="well"><span className="figure"><Icon path={tool.icon} size={58} /></span><h2 className="display">{plural(files.length, 'file')} ready to check</h2><p>MD5, SHA-1 and SHA-256 are worked out together in one pass.</p></div>
      )}
      {files.length > 0 && !busy && <FileStrip tool={tool} files={files} />}
    </ToolFrame>
  )
}
