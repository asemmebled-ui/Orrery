import { useState } from 'react'
import { Check, Field, Segmented, Slider } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { Presets, ToolFrame } from '../../renderer/components/ToolFrame'
import { copyText } from '../../renderer/lib/drafts'
import tool from './manifest'
import { choiceSchema, bitsOf, make, timeToGuess, type Choice, type Letters, type Phrase } from './make'
import words from './words.json'

const MANY = 5
const draw = (c: Choice): string[] => Array.from({ length: MANY }, () => make(c, words))
export default function Passwords() {
  const [kind, setKind] = useState<Choice['kind']>('words')
  const [l, setL] = useState<Letters>({ kind: 'letters', length: 20, upper: true, digits: true, signs: true, clear: false })
  const [w, setW] = useState<Phrase>({ kind: 'words', count: 6, between: '-', capital: false, digit: false })
  const now = kind === 'letters' ? l : w
  const [list, setList] = useState(() => draw(now))
  const set = (c: Choice): void => { if (c.kind === 'letters') setL(c); else setW(c); setKind(c.kind); setList(draw(c)) }
  const bits = bitsOf(now, words.length)
  const level = bits < 45 ? 1 : bits < 60 ? 2 : bits < 75 ? 3 : 4
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: 'Make new ones', run: () => setList(draw(now)) }}
      settings={
        <>
          <Segmented label="Kind" value={kind} onChange={(k) => set(k === 'words' ? w : l)} options={[['words', 'Words'], ['letters', 'Characters']]} />
          {kind === 'words' ? (
            <>
              <Slider label="Words" min={3} max={12} value={w.count} onChange={(count) => set({ ...w, count })} />
              <Field label="Between them">{(id) => <select id={id} className="input" value={w.between} onChange={(e) => set({ ...w, between: e.target.value })}><option value="-">Dashes</option><option value=" ">Spaces</option><option value=".">Dots</option><option value="_">Underscores</option><option value="">Nothing</option></select>}</Field>
              <Check checked={w.capital} onChange={(capital) => set({ ...w, capital })}>Begin each with a capital</Check>
              <Check checked={w.digit} onChange={(digit) => set({ ...w, digit })}>Add a number</Check>
            </>
          ) : (
            <>
              <Slider label="Length" min={8} max={64} value={l.length} onChange={(length) => set({ ...l, length })} />
              <Check checked={l.upper} onChange={(upper) => set({ ...l, upper })}>Capitals</Check>
              <Check checked={l.digits} onChange={(digits) => set({ ...l, digits })}>Numbers</Check>
              <Check checked={l.signs} onChange={(signs) => set({ ...l, signs })}>Signs</Check>
              <Check checked={l.clear} onChange={(clear) => set({ ...l, clear })} note="Leaves out l, 1, I, O and 0.">Easy to read out</Check>
            </>
          )}
          <Presets toolId={tool.id} options={{ ...now }} onLoad={(saved) => { const got = choiceSchema.safeParse(saved); if (got.success) set(got.data) }} />
          <p className="aside">Made on this PC from Windows' own secure randomness. Orrery does not keep them, so copy the one you like into a password manager.</p>
        </>
      }
    >
      <div className="secrets">
        <ul aria-label="Passwords">{list.map((p, i) => <li key={i}><span className="mono selectable">{p}</span><button className="btn" onClick={() => void copyText(p, 'Password copied')}><Icon path={GLYPH.copy} size={16} />Copy</button></li>)}</ul>
        <div className="strength" data-level={level}><i /><i /><i /><i /><span>{['', 'Weak', 'Fair', 'Good', 'Strong'][level]}, {Math.floor(bits)} bits</span></div>
        <p>Someone who stole a badly protected list and tries a hundred billion guesses a second would need <b>{timeToGuess(bits)}</b>, on average.</p>
      </div>
    </ToolFrame>
  )
}
