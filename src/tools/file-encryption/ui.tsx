import { useState } from 'react'
import { plural } from '../../shared/format'
import { Check, Field, Segmented } from '../../renderer/components/controls'
import { Icon } from '../../renderer/components/Icon'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { call, useUi } from '../../renderer/lib/store'
import { strengthOf } from '../../shared/strength'
import tool from './manifest'

export default function Encryption() {
  const { files, job, busy, start } = useTool(tool)
  const [chosen, setChosen] = useState<{ for: string; make: 'lock' | 'unlock' } | null>(null)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [see, setSee] = useState(false)
  const [sure, setSure] = useState(false)
  const id = files.map((f) => f.path).join('|')
  const make = chosen?.for === id ? chosen.make : files.length && files.every((f) => f.ext === 'orrery') ? 'unlock' : 'lock'
  const short = make === 'lock' && password !== '' && [...password].length < 8
  const mismatch = make === 'lock' && password !== '' && !short && password !== again
  const strength = strengthOf(password)
  const originals = job?.status === 'done' && make === 'lock' && job.outputs.length === job.inputs.length ? job.inputs : []
  const bin = async (): Promise<void> => {
    const went = await call('files:trash', { paths: originals, why: 'The locked copies stay. Until the Recycle Bin is emptied, anyone using this PC can still open these.' })
    if (went?.length) { useUi.getState().notify(`${plural(went.length, 'original')} moved to the Recycle Bin.`); useUi.setState((s) => ({ toolFiles: { ...s.toolFiles, [tool.id]: [] } })); useUi.getState().setToolJob(tool.id, null) }
  }

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: `${make === 'lock' ? 'Lock' : 'Unlock'}${files.length ? ` ${plural(files.length, 'file')}` : ''}`, disabled: !files.length || busy || !password || short || mismatch || (make === 'lock' && !sure),
        why: !files.length ? 'Add a file first.' : !password ? 'Type a password.' : short ? 'Use at least 8 characters.' : mismatch ? 'The two passwords are not the same.' : make === 'lock' && !sure ? 'Tick the box about losing the password.' : undefined, run: () => void start({ make, password })
      }}
      settings={
        <>
          <div className="field"><span className="label">Do this</span><Segmented label="Do this" value={make} onChange={(v) => setChosen({ for: id, make: v })} options={[['lock', 'Lock'], ['unlock', 'Unlock']]} /></div>
          <Field label="Password">{(i) => <input id={i} className="input" type={see ? 'text' : 'password'} autoComplete="off" maxLength={1000} value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          {make === 'lock' && (
            <>
              {password && <div className="strength" data-level={strength.level}><i /><i /><i /><i /><span>{strength.word}</span></div>}
              <Field label="Type it again">{(i) => <input id={i} className="input" type={see ? 'text' : 'password'} autoComplete="off" maxLength={1000} value={again} aria-invalid={mismatch && again !== ''} onChange={(e) => setAgain(e.target.value)} />}</Field>
            </>
          )}
          <Check checked={see} onChange={setSee}>Show password</Check>
          {make === 'lock' && <><p className="caution" role="note">If you lose this password, the file is gone for good. Nobody can open it without the password, including you and whoever made Orrery.</p><Check checked={sure} onChange={setSure}>I have written it down or will remember it</Check></>}
        </>
      }
    >
      {job ? (
        <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} note={make === 'lock' ? 'Each one was opened again to make sure the password works. Your originals are still there, unlocked.' : undefined}>
          {originals.length > 0 && <button className="btn" onClick={() => void bin()}>Move the originals to the Recycle Bin</button>}
        </JobStage>
      ) : !files.length ? <EmptyWell tool={tool} title="Add files to lock or unlock" /> : (
        <>
          <div className="well"><span className="figure"><Icon path={tool.icon} size={58} /></span><h2 className="display">{plural(files.length, 'file')} ready to {make}</h2><p>{make === 'lock' ? 'AES-256 with a key made from your password. The name of each file is hidden inside. Only Orrery can open the result. To send something to other people, a locked ZIP from Archives is easier.' : 'The file comes back under its own name. If anything in it was changed, you will be told and nothing is saved.'}</p></div>
          <FileStrip tool={tool} files={files} />
        </>
      )}
    </ToolFrame>
  )
}
