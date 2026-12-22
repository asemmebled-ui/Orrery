import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { CATEGORIES } from '../../shared/categories'
import { takes } from '../../shared/manifest'
import { formatBytes, plural, shortenName } from '../../shared/format'
import { isBuilt, placedTools, type Placed } from '../lib/registry'
import { tick } from '../lib/sound'
import { useUi } from '../lib/store'
import { centreOf, dust, neighbour, positionOf, skyFor, type Sky } from './geometry'

const TRAVEL_MS = 190

export function StarChart() {
  const box = useRef<HTMLDivElement>(null)
  const [sky, setSky] = useState<Sky | null>(null)
  const [near, setNear] = useState<string | null>(null)
  const [cursor, setCursor] = useState('image-resizer')
  const [travel, setTravel] = useState<[number, number] | null>(null)
  const [hidden, setHidden] = useState(document.hidden)
  const held = useUi((s) => s.held)
  const dragging = useUi((s) => s.dragging)
  const usage = useUi((s) => s.app.usage)
  const favourites = useUi((s) => s.app.favourites)

  useLayoutEffect(() => {
    const el = box.current!
    const measure = (): void => setSky(skyFor(el.clientWidth, el.clientHeight))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const change = (): void => setHidden(document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])

  const names = dragging ?? (held.length ? held.map((f) => f.name) : null)
  const offered = dragging?.map((name) => ({ name, kind: 'other' })) ?? held
  const choosing = names !== null
  const isLit = (p: Placed): boolean => names !== null && isBuilt(p.tool.id) && offered.some((f) => takes(p.tool, f))
  const named = useMemo(() => new Set([
    ...favourites,
    ...Object.entries(usage).sort((a, b) => b[1].count - a[1].count).slice(0, 5).map(([id]) => id)
  ]), [favourites, usage])

  const open = (p: Placed): void => {
    if (!sky || travel || !isBuilt(p.tool.id)) return
    tick()
    const files = held.filter((f) => takes(p.tool, f))
    const go = (): void => useUi.getState().openTool(p.tool.id, files)
    if (document.documentElement.dataset['motion'] === 'reduced') return go()
    setTravel(positionOf(sky, p))
    setTimeout(go, TRAVEL_MS)
  }

  const onKey = (e: KeyboardEvent, p: Placed): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      return open(p)
    }
    const next = sky && neighbour(sky, placedTools, p.tool.id, e.key)
    if (!next) return
    e.preventDefault()
    setCursor(next.tool.id)
    box.current?.querySelector<SVGGElement>(`[data-tool="${next.tool.id}"]`)?.focus()
  }
  const hint = (id: string | null): void => useUi.setState({ hinted: id })

  return (
    <div ref={box} className="chart" data-choosing={choosing} data-paused={hidden} data-travel={travel !== null}>
      {sky && (
        <svg className="sky" viewBox={`0 0 ${sky.w} ${sky.h}`} style={travel ? { transformOrigin: `${travel[0]}px ${travel[1]}px` } : undefined} role="group" aria-label="Star chart of tools. Use the arrow keys to move between stars.">
          <Backdrop sky={sky} />
          {!choosing && <Orrery sky={sky} />}
          {CATEGORIES.map((c) => {
            const [cx, cy] = centreOf(sky, c.at)
            const members = placedTools.filter((p) => p.category === c)
            const line = ([a, b]: readonly [number, number]): string => {
              const [p, q] = [c.points[a]!, c.points[b]!]
              return `M${cx + p[0] * sky.k} ${cy + p[1] * sky.k}L${cx + q[0] * sky.k} ${cy + q[1] * sky.k}`
            }
            const xs = members.map((m) => m.point[0])
            const ys = members.map((m) => m.point[1])
            const pad = 26
            return (
              <g key={c.id} className="constellation" data-on={near === c.id || (choosing && members.some(isLit) && near === c.id)} style={{ '--c': `var(--star-${c.id}, var(--star))`, '--trace': `var(--star-${c.id}, var(--accent))` } as CSSProperties}
                onPointerEnter={() => setNear(c.id)} onPointerLeave={() => setNear(null)}>
                <rect className="zone" x={cx + (Math.min(...xs) - pad) * sky.k} y={cy + (Math.min(...ys) - pad) * sky.k} width={(Math.max(...xs) - Math.min(...xs) + pad * 2) * sky.k} height={(Math.max(...ys) - Math.min(...ys) + pad * 2) * sky.k} />
                <path className="figure" d={c.lines.map(line).join('')} />
                {c.lines.map((l, i) => <path key={i} className="drawn" pathLength={1} d={line(l)} style={{ transitionDelay: `${i * 9}ms` }} />)}
                <text className="latin" x={cx + c.caption[0] * sky.k} y={cy + c.caption[1] * sky.k + 16}>{c.figureName}</text>
                <text className="title" x={cx + c.caption[0] * sky.k} y={cy + c.caption[1] * sky.k}>{c.name}</text>
                {members.map((p) => (
                  <Star key={p.tool.id} placed={p} at={positionOf(sky, p)} uses={usage[p.tool.id]?.count ?? 0} favourite={favourites.includes(p.tool.id)}
                    named={(choosing ? isLit(p) : named.has(p.tool.id))} lit={isLit(p)} tabbable={p.tool.id === cursor}
                    onOpen={() => open(p)} onKey={(e) => onKey(e, p)}
                    onHint={(on) => hint(on ? p.tool.id : null)} onFocus={() => { setCursor(p.tool.id); setNear(c.id); hint(p.tool.id) }} onBlur={() => { setNear(null); hint(null) }} />
                ))}
              </g>
            )
          })}
        </svg>
      )}
      {choosing && <Held names={names} waiting={dragging !== null} lit={placedTools.filter(isLit).length} />}
    </div>
  )
}

function Held({ names, waiting, lit }: { names: string[]; waiting: boolean; lit: number }) {
  const held = useUi((s) => s.held)
  const total = held.reduce((n, f) => n + f.size, 0)
  return (
    <div className={waiting ? 'held passive' : 'held'} role="status">
      <h2 className="display">{waiting ? 'Drop here, or on a star' : names.length === 1 ? shortenName(names[0]!, 26) : plural(names.length, 'file')}</h2>
      <p className="dim names">
        {!waiting && <><span className="mono">{formatBytes(total)}</span>. </>}
        {lit ? `${plural(lit, 'tool')} can use ${names.length === 1 ? 'this' : 'these'}.` : 'No finished tool can use this yet.'}
      </p>
      {!waiting && <div className="row"><button className="btn small" onClick={() => useUi.getState().hold([])}>Put {names.length === 1 ? 'it' : 'them'} down</button></div>}
    </div>
  )
}

interface StarProps {
  placed: Placed; at: [number, number]; uses: number; favourite: boolean; named: boolean; lit: boolean; tabbable: boolean
  onOpen(): void; onKey(e: KeyboardEvent): void; onHint(on: boolean): void; onFocus(): void; onBlur(): void
}

/** Built tools are solid stars that grow with use. Tools not built yet are small hollow rings. */
function Star({ placed: { tool, point }, at: [x, y], uses, favourite, named, lit, tabbable, onOpen, onKey, onHint, onFocus, onBlur }: StarProps) {
  const built = isBuilt(tool.id)
  const level = Math.min(1, Math.log2(1 + uses) / 6)
  const core = 3 + 2.2 * level
  const ray = 9 + 9 * level
  const side = point[2]
  const gap = built ? ray + 8 : 9
  const text = { l: { x: x - gap, y: y + 4, a: 'end' }, r: { x: x + gap, y: y + 4, a: 'start' }, t: { x, y: y - gap - 2, a: 'middle' }, b: { x, y: y + gap + 11, a: 'middle' } }[side]
  const n = core * 0.42
  return (
    <g className="star" data-tool={tool.id} data-built={built} data-named={named} data-lit={lit} role="button" tabIndex={tabbable ? 0 : -1}
      aria-label={`${tool.name}. ${tool.description}${built ? '' : ' Not built yet.'}`} aria-disabled={!built}
      onClick={onOpen} onKeyDown={onKey} onFocus={onFocus} onBlur={onBlur} onPointerEnter={() => onHint(true)} onPointerLeave={() => onHint(false)}>
      <circle className="hit" cx={x} cy={y} r={15} />
      <circle className="halo" cx={x} cy={y} r={built ? ray + 3 : 8} />
      {built ? (
        <>
          <path className="rays" opacity={0.55 + 0.45 * level} d={`M${x} ${y - ray}L${x + n} ${y - n}L${x + ray} ${y}L${x + n} ${y + n}L${x} ${y + ray}L${x - n} ${y + n}L${x - ray} ${y}L${x - n} ${y - n}Z`} />
          <circle className="core" cx={x} cy={y} r={core} />
        </>
      ) : <circle className="hollow" cx={x} cy={y} r={2.7} />}
      {favourite && <circle className="fav" cx={x} cy={y} r={core + 4} />}
      <text className="name" x={text.x} y={text.y} textAnchor={text.a as 'start' | 'middle' | 'end'}>{tool.name}</text>
    </g>
  )
}

const Backdrop = memo(function Backdrop({ sky }: { sky: Sky }) {
  const { w, h, k } = sky
  const [cx, cy] = [w / 2, h / 2]
  const reach = Math.hypot(cx, cy)
  const spokes = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * 2 * Math.PI
    return `M${cx + Math.sin(a) * 176 * k} ${cy - Math.cos(a) * 176 * k}L${cx + Math.sin(a) * reach} ${cy - Math.cos(a) * reach}`
  }).join('')
  const degrees = Array.from({ length: 180 }, (_, i) => {
    const a = (i / 180) * 2 * Math.PI
    const r = 300 * k
    const len = i % 15 === 0 ? 10 : i % 5 ? 3 : 6
    return `M${cx + Math.sin(a) * r} ${cy - Math.cos(a) * r}L${cx + Math.sin(a) * (r + len)} ${cy - Math.cos(a) * (r + len)}`
  }).join('')
  const hours = [1, 2, 3, 4, 8, 9, 10, 11]
  return (
    <g aria-hidden="true">
      <path className="dust" d={dust(sky, 1500, 7, true)} strokeWidth={0.9} opacity={0.34} />
      <path className="dust" d={dust(sky, 190, 21, false)} strokeWidth={1.5} opacity={0.42} />
      <path className="ring faint" d={spokes} opacity={0.7} />
      {[176, 300, 440, 590].map((r) => <circle key={r} className={r === 300 ? 'ring' : 'ring faint'} cx={cx} cy={cy} r={r * k} />)}
      <path className="ring" d={degrees} />
      <ellipse className="ring dashed" cx={cx + 40 * k} cy={cy - 22 * k} rx={430 * k} ry={236 * k} transform={`rotate(-23.4 ${cx} ${cy})`} />
      <rect className="neat" x={7.5} y={7.5} width={w - 15} height={h - 15} />
      <rect className="neat" x={14.5} y={14.5} width={w - 29} height={h - 29} />
      <path className="neat-ticks" strokeDasharray={`${(w - 22) / 48} ${(w - 22) / 48}`} d={`M11 11H${w - 11}M11 ${h - 11}H${w - 11}`} />
      <path className="neat-ticks" strokeDasharray={`${(h - 22) / 24} ${(h - 22) / 24}`} d={`M11 11V${h - 11}M${w - 11} 11V${h - 11}`} />
      {w >= 1100 && hours.map((n) => <text key={n} className="coord" x={(n / 12) * w} y={27} textAnchor="middle">{(24 - n * 2) % 24}h</text>)}
      {w >= 1100 && [60, 30, 0, -30, -60].map((deg) => <text key={deg} className="coord" x={19} y={h / 2 - (deg / 90) * (h / 2 - 20) + 3}>{deg > 0 ? `+${deg}` : deg}°</text>)}
    </g>
  )
})

const PLANETS = [
  { r: 32, size: 2.6, period: 70, at: 40 }, { r: 46, size: 3.6, period: 110, at: 205 }, { r: 61, size: 3.8, period: 160, at: 318 }, { r: 76, size: 3, period: 230, at: 130 },
  { r: 93, size: 6.5, period: 340, at: 250 }, { r: 110, size: 5.6, period: 460, at: 12 }, { r: 124, size: 4, period: 620, at: 162 }
]

/** The mechanical model at the centre. Its hub opens the palette, and an arc round it shows running jobs. */
const Orrery = memo(function Orrery({ sky }: { sky: Sky }) {
  const progress = useUi((s) => {
    const running = s.jobs.filter((j) => j.status === 'running')
    return running.length ? running.reduce((n, j) => n + (j.progress ?? 0), 0) / running.length : null
  })
  const keys = useUi((s) => s.app.settings.shortcuts.palette ?? 'Ctrl+K')
  const { k } = sky
  const round = 2 * Math.PI * 21 * k
  const openPalette = (): void => useUi.getState().openPalette()
  const teeth = (2 * Math.PI * 140 * k) / 144
  return (
    <g className="orrery" transform={`translate(${sky.w / 2} ${sky.h / 2})`}>
      <g className="spin" style={{ '--period': '900s' } as CSSProperties}><circle className="teeth" r={140 * k} strokeDasharray={`${teeth * 0.5} ${teeth * 0.5}`} opacity={0.5} /></g>
      <circle className="orbit" r={137 * k} />
      {PLANETS.map((p) => (
        <g key={p.r}>
          <circle className="orbit" r={p.r * k} />
          <g transform={`rotate(${p.at})`}>
            <g className="spin" style={{ '--period': `${p.period}s` } as CSSProperties}>
              <path className="arm" d={`M0 0V${-(p.r - p.size) * k}`} />
              <circle className={p.r % 2 ? 'planet solid' : 'planet'} cy={-p.r * k} r={p.size * k} />
              {p.r === 110 && <ellipse className="orbit" cy={-p.r * k} rx={10 * k} ry={3 * k} />}
            </g>
          </g>
        </g>
      ))}
      <g className="hub" role="button" tabIndex={0} aria-label="Search tools" onClick={openPalette} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPalette() } }}>
        <circle r={26 * k} fill="transparent" />
        <circle className="focus" r={26 * k} />
        <circle className="sun" r={11 * k} />
        <circle className="orbit" r={15 * k} />
        {progress !== null && <circle className="progress" r={21 * k} strokeDasharray={round} strokeDashoffset={round * (1 - progress)} transform="rotate(-90)" />}
      </g>
      <text className="prompt" y={163 * k}>{keys} to search</text>
    </g>
  )
})
