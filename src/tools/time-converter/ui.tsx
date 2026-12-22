import { useEffect, useMemo, useState } from 'react'
import { Field } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { copyText, useDraft } from '../../renderer/lib/drafts'
import tool from './manifest'
import { ago, momentOf, offsetAt, offsetText, placeName, understand, week, zoneFor, zoneNames } from './time'

const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone
const ALL = zoneNames()
const START = [...new Set([HERE, 'UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo'])]
const two = (n: number): string => String(n).padStart(2, '0')
const wall = (at: number, z: string): string => { const d = new Date(at + offsetAt(z, at)); return `${String(d.getUTCFullYear()).padStart(4, '0')}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}` }

export default function Times() {
  const [text, setText] = useDraft('time:text', '')
  const [zones, setZones] = useDraft('time:zones', START)
  const [moment, setMoment] = useDraft<number | null>('time:at', null)
  const [now, setNow] = useState(() => Date.now())
  const [adding, setAdding] = useState('')
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const got = useMemo(() => understand(text, HERE), [text])
  const at = got?.at ?? moment ?? now
  const live = !got && moment === null
  const minutes = (() => { const d = new Date(at + offsetAt(HERE, at)); return d.getUTCHours() * 60 + d.getUTCMinutes() })()
  const w = week(at, HERE)
  const rows: [string, string][] = [['Seconds', String(Math.floor(at / 1000))], ['Milliseconds', String(at)], ['ISO 8601', new Date(at).toISOString()], ['Here', `${wall(at, HERE)}`], ['For email', new Date(at).toUTCString()], ['Week', `${w.year}-W${two(w.week)}`]]
  const move = (to: number): void => { setText(''); setMoment(to) }
  const matches = ALL.filter((z) => z.toLowerCase().replace(/_/g, ' ').includes(adding.trim().toLowerCase())).slice(0, 60)
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: 'Back to now', disabled: live, run: () => { setText(''); setMoment(null) } }}
      settings={
        <>
          <Field label="Add a place" hint="Type a large city or a region.">
            {(id) => <><input id={id} className="input" list={`${id}-zones`} placeholder="Tokyo" value={adding} onChange={(e) => { const v = e.target.value; const hit = zoneFor(v, ALL); if (hit) { setZones((z) => (z.includes(hit) ? z : [...z, hit])); setAdding('') } else setAdding(v) }} /><datalist id={`${id}-zones`}>{matches.map((z) => <option key={z} value={z}>{offsetText(offsetAt(z, at))}</option>)}</datalist></>}
          </Field>
          <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="mono copyable"><span className="selectable">{v}</span><button className="icon-btn" aria-label={`Copy ${k}`} title="Copy" onClick={() => void copyText(v)}><Icon path={GLYPH.copy} size={14} /></button></dd></div>)}</dl>
        </>
      }
    >
      <div className="times">
        <Field label="A timestamp or a date">{(id) => <input id={id} className="input mono large" spellCheck={false} autoFocus aria-invalid={text !== '' && !got} placeholder="1798000000, or 2026-12-22 15:30" value={text} onChange={(e) => { setText(e.target.value); setMoment(null) }} />}</Field>
        <p className="aside" role="status">{text && !got ? 'That is not a time Orrery can read. Try 2026-12-22 15:30.' : `${got ? `Read as ${got.as}. ` : live ? 'Now. ' : ''}${live ? '' : `${ago(at, now)}. `}${new Date(at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}</p>
        <div className="day-line"><span className="mono">{two(Math.floor(minutes / 60))}:{two(minutes % 60)}</span><input type="range" className="slider" aria-label="Time of day here" min={0} max={1439} step={15} value={minutes} style={{ '--at': minutes / 1439 } as React.CSSProperties} onChange={(e) => { const m = Number(e.target.value); const t = momentOf(HERE, `${wall(at, HERE).slice(0, 10)} ${two(Math.floor(m / 60))}:${two(m % 60)}`); if (t) move(t.at) }} /></div>
        <ul className="zones" aria-label="The same moment elsewhere">
          {zones.map((z) => {
            const local = at + offsetAt(z, at)
            const d = new Date(local)
            const hour = d.getUTCHours() + d.getUTCMinutes() / 60
            const days = Math.floor(local / 86_400_000) - Math.floor((at + offsetAt(HERE, at)) / 86_400_000)
            return (
              <li key={z} data-here={z === HERE}>
                <span className="sun" data-up={hour >= 6 && hour < 18} aria-hidden="true"><i style={{ transform: `rotate(${(hour / 24) * 360}deg)` }} /></span>
                <span><b>{placeName(z)}</b><small>{z === HERE ? 'You are here. ' : ''}{offsetText(offsetAt(z, at))}</small></span>
                <span className="mono big">{two(d.getUTCHours())}:{two(d.getUTCMinutes())}<small>{days > 0 ? 'the next day' : days < 0 ? 'the day before' : d.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })}</small></span>
                <button className="icon-btn" aria-label={`Remove ${placeName(z)}`} title="Remove" disabled={z === HERE} onClick={() => setZones((all) => all.filter((x) => x !== z))}><Icon path={GLYPH.close} size={14} /></button>
              </li>
            )
          })}
        </ul>
      </div>
    </ToolFrame>
  )
}
