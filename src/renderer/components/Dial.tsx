import type { JobStatus } from '../../shared/ipc'

interface Props { progress: number | null; status: JobStatus; size?: number; label?: string }

/** Progress as an arc sweeping round a graduated dial. With no known amount, a hand turns instead. */
export function Dial({ progress, status, size = 34, label }: Props) {
  const large = size >= 90
  const r = 50 - (large ? 9 : 6)
  const round = 2 * Math.PI * r
  const shown = status === 'done' ? 1 : (progress ?? 0)
  const unknown = status === 'running' && progress === null
  const count = large ? 60 : 12
  const ticks = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 2 * Math.PI
    const inner = r - (large ? (i % 5 ? 9 : 13) : 14)
    return `M${50 + Math.sin(a) * inner} ${50 - Math.cos(a) * inner}L${50 + Math.sin(a) * (r - 6)} ${50 - Math.cos(a) * (r - 6)}`
  }).join('')
  const mark = { done: 'M36 51l10 10 19-21', failed: 'M39 39l22 22M61 39 39 61', cancelled: 'M37 50h26', queued: '', running: '' }[status]
  return (
    <svg
      className="dial" data-state={unknown ? 'unknown' : status} width={size} height={size} viewBox="0 0 100 100" fill="none"
      role={status === 'running' ? 'progressbar' : 'img'} aria-label={label ?? status}
      {...(status === 'running' && !unknown ? { 'aria-valuenow': Math.round(shown * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 } : {})}
    >
      <path className="ticks" d={ticks} strokeWidth={large ? 0.8 : 3} />
      <circle className="track" cx="50" cy="50" r={r} strokeWidth={large ? 2 : 5} />
      <circle className="arc" cx="50" cy="50" r={r} strokeWidth={large ? 3.5 : 8} strokeDasharray={round} strokeDashoffset={round * (1 - shown)} transform="rotate(-90 50 50)" />
      {unknown && <path className="hand" d={`M50 50V${50 - r}`} strokeWidth={large ? 2 : 6} />}
      {mark && <path d={mark} stroke="currentColor" strokeWidth={large ? 3 : 8} />}
      {large && status === 'running' && !unknown && <text x="50" y="50" fontSize="15">{Math.floor(shown * 100)}%</text>}
    </svg>
  )
}
