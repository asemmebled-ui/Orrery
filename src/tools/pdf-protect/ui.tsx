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

export default function Protect() {
  const { files, job, busy, start } = useTool(tool)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [owner, setOwner] = useState('')
  const [shown, setShown] = useState(false)
  const [may, setMay] = useState({ print: true, copy: true, edit: true })
  const limits = !may.print || !may.copy || !may.edit
  const why = !files.length ? 'Add a PDF first.' : !password && !limits ? 'Enter a password, or switch off something readers may do.' : password && !shown && password !== again ? 'Type the same password in both boxes.' : undefined
  const type = shown ? 'text' : 'password'
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Protect ${plural(files.length, 'PDF')}` : 'Protect', disabled: busy || why !== undefined, why, run: () => void start({ password, owner: limits ? owner : '', ...may }) }}
      settings={
        <>
          <Field label="Password to open it" hint={password && password.length < 10 ? 'Short passwords are easy to guess. Twelve characters or more is safer.' : 'Leave this empty to set limits only.'}>
            {(id) => <input id={id} className="input" type={type} autoComplete="new-password" spellCheck={false} maxLength={120} value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          {!shown && password && <Field label="Type it again">{(id) => <input id={id} className="input" type="password" autoComplete="new-password" maxLength={120} aria-invalid={again !== '' && !password.startsWith(again)} value={again} onChange={(e) => setAgain(e.target.value)} />}</Field>}
          <Check checked={shown} onChange={setShown}>Show password</Check>
          <div className="field">
            <span className="label">Readers may</span>
            <Check checked={may.print} onChange={(print) => setMay({ ...may, print })}>Print</Check>
            <Check checked={may.copy} onChange={(copy) => setMay({ ...may, copy })}>Copy text and pictures</Check>
            <Check checked={may.edit} onChange={(edit) => setMay({ ...may, edit })}>Change pages, comments and forms</Check>
          </div>
          {limits && (
            <Field label="Owner password" hint="Lifts the limits later. Leave it empty and Orrery uses a long random one.">
              {(id) => <input id={id} className="input" type={type} autoComplete="new-password" spellCheck={false} maxLength={120} value={owner} onChange={(e) => setOwner(e.target.value)} />}
            </Field>
          )}
          <p className="aside">{limits ? 'Limits are a request that PDF readers choose to respect. Only the password to open it truly keeps people out. ' : ''}Encrypted with AES-256. A lost password cannot be recovered, and your original stays unlocked.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add a PDF to protect" /> : (
        <div className="papers">
          <ul>{files.map((f) => <Row key={f.path} file={f} />)}</ul>
          <button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button>
        </div>
      )}
    </ToolFrame>
  )
}

function Row({ file }: { file: FileInfo }) {
  const { data, error } = useQuery<PdfSummary>(tool.id, 'inspect', { path: file.path })
  const [tone, text] = error ? ['bad', error.message] as const : !data ? ['', 'Checking'] as const
    : data.state === 'locked' ? ['bad', 'Already has a password. Remove it with the Unlocker first.'] as const
    : data.state === 'limited' ? ['', 'Has limits already. Yours will replace them.'] as const : ['', 'Anyone can open this now.'] as const
  return <PaperRow toolId={tool.id} file={file} pages={data?.pages} hidden={!data || data.state === 'locked'} tone={tone} text={text} />
}
