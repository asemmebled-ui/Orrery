import { useMemo, useState } from 'react'
import { Field } from '../../renderer/components/controls'
import { Icon } from '../../renderer/components/Icon'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { copyText, useDraft } from '../../renderer/lib/drafts'
import tool from './manifest'
import { convert, kindById, KINDS, pretty, readNumber, understand } from './units'

const START = { kind: 'length', from: 'mi', to: 'km', text: '1' }
export default function Units() {
  const [s, setS] = useDraft('units', START)
  const [ask, setAsk] = useState('')
  const kind = kindById(s.kind)
  const n = readNumber(s.text)
  const [a, b] = [kind.units.find((x) => x.id === s.from)!, kind.units.find((x) => x.id === s.to)!]
  const result = n === null ? null : convert(kind, s.from, s.to, n)
  const rows = useMemo(() => (n === null ? [] : kind.units.filter((x) => x.id !== s.from).map((x) => ({ x, v: convert(kind, s.from, x.id, n) }))), [kind, s.from, n])
  const said = ask.trim() ? understand(ask) : null
  const take = (): void => { if (!said) return; setS({ kind: said.kind.id, from: said.from, to: said.to ?? said.kind.first.find((f) => f !== said.from) ?? said.kind.units.find((x) => x.id !== said.from)!.id, text: String(said.n) }); setAsk('') }
  const select = (side: 'from' | 'to', label: string) => (
    <Field label={label}>{(id) => <select id={id} className="input" value={s[side]} onChange={(e) => { const v = e.target.value; const other = side === 'from' ? 'to' : 'from'; setS((x) => ({ ...x, [side]: v, ...(x[other] === v ? { [other]: x[side] } : {}) })) }}>{kind.units.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.sign})</option>)}</select>}</Field>
  )
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: 'Copy the answer', disabled: result === null || !Number.isFinite(result), run: () => void copyText(`${pretty(result!).replace(/,/g, '')} ${b.sign}`, 'Answer copied') }}
      settings={<><span className="label">Kind</span><div className="kinds" role="radiogroup" aria-label="Kind">{KINDS.map((k) => <button key={k.id} role="radio" aria-checked={k.id === s.kind} className="btn small" onClick={() => setS({ kind: k.id, from: k.first[0], to: k.first[1], text: s.text })}>{k.name}</button>)}</div></>}
    >
      <div className="units">
        <form onSubmit={(e) => { e.preventDefault(); take() }}><input className="input large" autoFocus aria-label="Ask in words" placeholder="Ask in words: 5 miles to km, 72 f in c, 3 parsec" value={ask} onChange={(e) => setAsk(e.target.value)} />{ask.trim() && <p className="aside" role="status">{said ? <>{said.kind.name}: <b>{pretty(said.n)} {said.kind.units.find((x) => x.id === said.from)!.sign}{said.to && ` is ${pretty(convert(said.kind, said.from, said.to, said.n))} ${said.kind.units.find((x) => x.id === said.to)!.sign}`}</b>. Press Enter to use it below.</> : 'Write a number, a unit, "to" and another unit of the same kind.'}</p>}</form>
        <div className="equation">
          <div><input className="input mono large" aria-label={`Amount in ${a.name}`} aria-invalid={n === null} value={s.text} onChange={(e) => setS((x) => ({ ...x, text: e.target.value }))} />{select('from', 'From')}</div>
          <button className="btn" aria-label="Swap" title="Swap" onClick={() => setS((x) => ({ ...x, from: x.to, to: x.from }))}><Icon path="M4 8h15 M15 4l4 4-4 4 M20 16H5 M9 12l-4 4 4 4" size={18} /></button>
          <div><output className="unit-answer mono selectable" aria-live="polite">{result === null ? '' : pretty(result)}</output>{select('to', 'To')}</div>
        </div>
        <dl className="all-units">{rows.map(({ x, v }) => <div key={x.id} data-on={x.id === s.to}><dt>{x.name}</dt><dd className="mono"><button title="Show this one" onClick={() => setS((o) => ({ ...o, to: x.id }))}>{pretty(v)} <span>{x.sign}</span></button></dd></div>)}</dl>
      </div>
    </ToolFrame>
  )
}
