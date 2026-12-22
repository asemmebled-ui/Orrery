import { useMemo, useState } from 'react'
import { Segmented } from '../../renderer/components/controls'
import { TextPane } from '../../renderer/components/Text'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { copyText, useDraft } from '../../renderer/lib/drafts'
import { CODES, decode, encode, readJwt, type Code } from './codes'
import tool from './manifest'

/** The browser knows every named character. A parser that never joins the page cannot run anything. */
const named = (t: string): string => t.replace(/&(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});/gi, (e) => new DOMParser().parseFromString(e, 'text/html').documentElement.textContent ?? e)

export default function Encoder() {
  const [text, setText] = useDraft('encoder:text', '')
  const [code, setCode] = useDraft<Code | 'jwt'>('encoder:code', 'base64')
  const [way, setWay] = useDraft<'to' | 'from'>('encoder:way', 'to')
  const [opened] = useState(() => Date.now())
  const token = useMemo(() => (code === 'jwt' && text.trim() ? readJwt(text) : null), [code, text])
  const got = code === 'jwt' || !text ? null : way === 'to' ? { ok: true as const, text: encode(text, code) } : decode(text, code, named)
  const result = got?.ok ? got.text : token && typeof token === 'object' ? JSON.stringify(token.payload, null, 2) : ''
  const problem = got && !got.ok ? got.why : typeof token === 'string' ? token : null
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: 'Copy the result', disabled: !result, why: text ? undefined : 'Write or paste something first.', run: () => void copyText(result, 'Result copied') }}
      settings={
        <>
          <div className="field"><span className="label">Code</span><select className="input" aria-label="Code" value={code} onChange={(e) => setCode(e.target.value as Code | 'jwt')}>{CODES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}<option value="jwt">JWT, a sign-in token</option></select></div>
          {code !== 'jwt' && <Segmented label="Direction" value={way} onChange={setWay} options={[['to', 'Encode'], ['from', 'Decode']]} />}
          <p className="aside">{{ base64: 'Turns anything into plain letters that survive email and settings files.', base64url: 'The same, without signs that mean something in a web address.', url: 'Makes text safe to put inside a web address.', html: 'Shows signs such as < on a web page instead of letting them do something.', hex: 'Every byte as two digits.', jwt: 'Shows what a token says. It does not check who signed it, so do not trust it for that.' }[code]}</p>
          <p className="aside">This is a way of writing, not a way of hiding. Anyone can turn it back.</p>
          {code !== 'jwt' && <div><button className="btn small" disabled={!result} onClick={() => { setText(result); setWay(way === 'to' ? 'from' : 'to') }}>Use the result as input</button></div>}
        </>
      }
    >
      <div className="panes stacked">
        <TextPane label={code === 'jwt' ? 'Token' : way === 'to' ? 'Text' : (CODES.find(([c]) => c === code)?.[1] ?? '')} value={text} onChange={setText} bad={problem !== null} placeholder="Write or paste here" autoFocus />
        {code === 'jwt' && token && typeof token === 'object' ? (
          <div className="token">
            <dl className="facts">{token.times.map((t) => <div key={t.name}><dt>{t.name}</dt><dd className="mono">{new Date(t.at).toLocaleString()}{t.name === 'Runs out' && t.at < opened ? ', already over' : ''}</dd></div>)}</dl>
            <div className="panes"><TextPane label="Header" value={JSON.stringify(token.header, null, 2)} copy /><TextPane label="What it says" value={result} copy /></div>
          </div>
        ) : <TextPane label="Result" value={result} copy placeholder="The result appears here" />}
      </div>
      <p className="verdict-line" role="status" data-tone={problem ? 'bad' : ''}>{problem ?? (got?.ok ? got.note : '')}</p>
    </ToolFrame>
  )
}
