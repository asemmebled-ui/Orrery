import { useEffect, useState } from 'react'
import { clock, dayOf, elapsedOf, isRunning, leftOf, NAMES, type FocusAction, type FocusSettings } from '../../shared/focus'
import type { FocusView } from '../../shared/ipc'
import { plural } from '../../shared/format'
import { Check, NumberField, Segmented } from '../../renderer/components/controls'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { isTyping } from '../../renderer/lib/keys'
import { call } from '../../renderer/lib/store'
import tool from './manifest'

const act = (a: FocusAction): void => void call('focus:act', a)
const R = 88
export default function FocusTimer() {
  const [v, setV] = useState<FocusView | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { void call('focus:view').then((x) => setV(x ?? null)); const off = window.orrery.on('focus', setV); const t = setInterval(() => setNow(Date.now()), 100); return () => { off(); clearInterval(t) } }, [])
  useEffect(() => { const on = (e: KeyboardEvent): void => { if (e.key === ' ' && !isTyping(e.target) && !(e.target instanceof HTMLButtonElement) && !document.querySelector('[aria-modal="true"]')) { e.preventDefault(); act({ do: 'toggle' }) } }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on) }, [])
  if (!v) return null
  const f = v.focus
  const s = f.settings
  const watch = f.mode === 'stopwatch'
  const run = isRunning(f)
  const up = elapsedOf(f, now)
  const share = watch ? (up % 60_000) / 60_000 : leftOf(f, now) / (s[f.phase] * 60_000)
  const change = (patch: Partial<FocusSettings>): void => act({ do: 'settings', settings: { ...s, ...patch } })
  const today = f.today.day === dayOf(now) ? f.today : { count: 0, minutes: 0 }
  const turn = share * 2 * Math.PI
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: run ? 'Pause' : watch ? (up ? 'Carry on' : 'Start') : `Start ${f.phase === 'focus' ? 'focusing' : 'the break'}`, run: () => act({ do: 'toggle' }) }}
      settings={
        <>
          <Segmented label="Kind" value={f.mode} onChange={(mode) => act({ do: 'mode', mode })} options={[['pomodoro', 'Pomodoro'], ['stopwatch', 'Stopwatch']]} />
          {!watch && (
            <>
              <div className="trio"><NumberField label="Focus" unit="min" max={180} value={s.focus} onChange={(n) => change({ focus: n ?? 1 })} /><NumberField label="Break" unit="min" max={60} value={s.short} onChange={(n) => change({ short: n ?? 1 })} /><NumberField label="Long" unit="min" max={120} value={s.long} onChange={(n) => change({ long: n ?? 1 })} /></div>
              <NumberField label="Long break after" unit="rounds" min={2} max={12} value={s.rounds} onChange={(n) => change({ rounds: Math.max(2, n ?? 2) })} />
              <Check checked={s.auto} onChange={(auto) => change({ auto })}>Go on to the next by itself</Check>
              <Check checked={s.sound} onChange={(sound) => change({ sound })}>Sound when time is up</Check>
              <dl className="facts"><div><dt>Finished today</dt><dd className="mono">{today.count}</dd></div><div><dt>Time focused</dt><dd className="mono">{today.minutes >= 60 ? `${Math.floor(today.minutes / 60)} h ${today.minutes % 60} min` : `${today.minutes} min`}</dd></div></dl>
            </>
          )}
          <Check checked={v.mini} onChange={(open) => act({ do: 'mini', open })} note="Stays above other windows. Drag it where you like.">Small window</Check>
          <p className="aside">It keeps time while Orrery is in the tray.</p>
        </>
      }
    >
      <div className="focus">
        <svg viewBox="0 0 220 220" className="focus-dial" data-run={run} role="img" aria-label={watch ? 'Stopwatch' : NAMES[f.phase]}>
          <path className="ticks" d={Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * 2 * Math.PI; const r = i % 5 ? 98 : 95; return `M${110 + Math.sin(a) * r} ${110 - Math.cos(a) * r}L${110 + Math.sin(a) * 103} ${110 - Math.cos(a) * 103}` }).join('')} />
          <circle cx="110" cy="110" r={R} className="track" />
          <circle cx="110" cy="110" r={R} className="arc" strokeDasharray={2 * Math.PI * R} strokeDashoffset={2 * Math.PI * R * (1 - share)} transform="rotate(-90 110 110)" />
          <circle cx={110 + Math.sin(turn) * R} cy={110 - Math.cos(turn) * R} r="5.5" className="planet" />
          {/* One moon for each round of the set. */}
          {!watch && Array.from({ length: s.rounds }, (_, i) => <circle key={i} cx={110 + (i - (s.rounds - 1) / 2) * 13} cy="150" r="3.6" className="moon" data-full={i < f.done} />)}
          <text x="110" y="112" className="time" role="timer">{watch ? clock(up, true) : clock(leftOf(f, now))}</text>
          <text x="110" y="78" className="phase">{watch ? 'Stopwatch' : NAMES[f.phase]}</text>
          {watch && <text x="110" y="134" className="tenth">.{Math.floor((up % 1000) / 100)}</text>}
        </svg>
        <div className="row">{watch ? <button className="btn" disabled={!run} onClick={() => act({ do: 'lap' })}>Lap</button> : <button className="btn" onClick={() => act({ do: 'skip' })}>Skip this</button>}<button className="btn" onClick={() => act({ do: 'reset' })}>Start over</button><span className="dim"><kbd>Space</kbd> {run ? 'pauses' : 'starts'}</span></div>
        {watch && f.laps.length > 0 && <ol className="laps" reversed>{f.laps.map((l, i) => ({ l, d: l - (f.laps[i - 1] ?? 0), i })).reverse().map(({ l, d, i }) => <li key={i}><span className="dim">Lap {i + 1}</span><span className="mono">{clock(d, true)}.{Math.floor((d % 1000) / 100)}</span><span className="mono dim">{clock(l, true)}</span></li>)}</ol>}
        {!watch && <p className="dim">{f.phase === 'focus' ? `Round ${f.done + 1} of ${s.rounds}. Then ${f.done + 1 >= s.rounds ? 'a long break' : 'a short one'}.` : `${plural(f.done, 'round')} done in this set.`}</p>}
      </div>
    </ToolFrame>
  )
}
