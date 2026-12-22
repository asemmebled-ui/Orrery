import { useState } from 'react'
import { plural } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import type { PdfSummary } from '../../shared/pdf'
import { Check, Field } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { PaperRow } from '../../renderer/components/PaperRow'
import { EmptyWell, JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'

export default function Unlocker() {
  const { files, job, busy, start } = useTool(tool)
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length ? `Unlock ${plural(files.length, 'PDF')}` : 'Unlock', disabled: !files.length || busy, why: files.length ? undefined : 'Add a PDF first.',
        run: () => void start({ password })
      }}
      settings={
        <>
          <Field label="Password" hint="Leave this empty if the PDF opens normally but will not print or copy.">
            {(id) => <input id={id} className="input" type={shown ? 'text' : 'password'} autoComplete="off" spellCheck={false} maxLength={500} value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <Check checked={shown} onChange={setShown}>Show password</Check>
          <p className="aside">Orrery removes a password you already know. It does not guess or crack one. The password is used once and never saved.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add a locked PDF" /> : (
        <div className="papers">
          <ul>{files.map((f) => <Row key={f.path} file={f} password={password} />)}</ul>
          <button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button>
        </div>
      )}
    </ToolFrame>
  )
}

function Row({ file, password }: { file: FileInfo; password: string }) {
  const { data, error, loading } = useQuery<PdfSummary>(tool.id, 'inspect', { path: file.path, password }, 250)
  const [tone, text]: ['' | 'good' | 'bad', string] = error ? ['bad', error.message]
    : !data ? ['', 'Checking']
    : data.state === 'open' ? ['', 'Not locked. Nothing to remove.']
    : data.state === 'limited' ? ['good', data.limits.length ? `Opens, but blocks ${data.limits.join(', ')}. Ready to unlock.` : 'Opens, but has an owner password. Ready to unlock.']
    : data.opens ? ['good', 'The password fits. Ready to unlock.']
    : password && !loading ? ['bad', 'That password does not open it.'] : ['', 'Needs its password to open.']
  return <PaperRow toolId={tool.id} file={file} pages={data?.pages} hidden={!data || data.state === 'locked'} tone={tone} text={text} />
}
