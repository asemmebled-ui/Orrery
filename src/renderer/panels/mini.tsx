import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/spline-sans-mono/wght.css'
import '../styles/tokens.css'
import '../styles/base.css'
import '../styles/shell.css'
import './panel.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { clock, elapsedOf, isRunning, leftOf, NAMES, type Focus, type FocusAction } from '../../shared/focus'
import { Dial } from '../components/Dial'
import { Icon } from '../components/Icon'

interface Told { focus: Focus; theme: string }
const panel = (window as unknown as { panel: { state(): Promise<Told | null>; act(a: FocusAction): void; onState(l: (s: Told) => void): void } }).panel

function Mini() {
  const [told, setTold] = useState<Told | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { panel.onState(setTold); void panel.state().then((s) => { if (s) setTold(s) }); const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [])
  useEffect(() => { if (told) document.documentElement.dataset['theme'] = told.theme }, [told])
  if (!told) return null
  const f = told.focus
  const run = isRunning(f)
  const watch = f.mode === 'stopwatch'
  const left = leftOf(f, now)
  return (
    <div className="mini-timer">
      <Dial progress={watch ? (elapsedOf(f, now) % 60_000) / 60_000 : 1 - left / (f.settings[f.phase] * 60_000)} status={run ? 'running' : 'queued'} size={58} label="Time" />
      <div><b role="timer">{watch ? clock(elapsedOf(f, now), true) : clock(left)}</b><small>{watch ? 'Stopwatch' : NAMES[f.phase]}</small></div>
      <div className="buttons">
        <button aria-label={run ? 'Pause' : 'Start'} title={run ? 'Pause' : 'Start'} onClick={() => panel.act({ do: 'toggle' })}><Icon path={run ? 'M8 5v14 M16 5v14' : 'M7 4l13 8-13 8z'} size={17} /></button>
        <button aria-label="Close this small window" title="Close" onClick={() => panel.act({ do: 'mini', open: false })}><Icon path="M6 6l12 12 M18 6 6 18" size={16} /></button>
        <button aria-label={watch ? 'Lap' : 'Skip'} title={watch ? 'Lap' : 'Skip'} onClick={() => panel.act({ do: watch ? 'lap' : 'skip' })}><Icon path={watch ? 'M6 3v18 M6 4h12l-3 4 3 4H6' : 'M5 5l9 7-9 7z M18 5v14'} size={16} /></button>
        <button aria-label="Open Orrery" title="Open Orrery" onClick={() => panel.act({ do: 'main' })}><Icon path="M9 5H5v14h14v-4 M13 5h6v6 M19 5l-9 9" size={16} /></button>
      </div>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Mini />)
