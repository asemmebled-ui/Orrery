import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { isGuarded } from '../../shared/guard'
import type { FileInfo } from '../../shared/ipc'
import { FolderWell, pickFolder } from '../../renderer/components/Folders'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { useRoom } from '../../renderer/components/PdfPages'
import { JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { find, treemap, type Node } from './tree'

interface Drive { path: string; size: number; free: number }
interface Scan { root: string; tree: Node; closed: number }
const HEAD = 21

/** Takes a node out and gives its size back to everything above it. */
function without(root: Node, names: string[]): Node {
  const [first, ...rest] = names
  const hit = root.c?.find((c) => c.n === first && !c.rest)
  if (!hit || !root.c) return root
  const now = rest.length ? without(hit, rest) : null
  const c = now ? root.c.map((x) => (x === hit ? now : x)) : root.c.filter((x) => x !== hit)
  return { ...root, c, s: root.s - hit.s + (now?.s ?? 0), f: root.f - hit.f + (now?.f ?? 0) }
}

export default function DiskMap() {
  const { files, job, start } = useTool(tool)
  const drives = useQuery<Drive[]>(tool.id, 'drives', {})
  const [trail, setTrail] = useState<string[]>([])
  const [picked, setPicked] = useState<string | null>(null)
  const [removed, setRemoved] = useState<{ job: string; list: string[][] }>({ job: '', list: [] })
  const room = useRef<HTMLDivElement>(null)
  const scan = job?.status === 'done' ? (job.data as Scan) : null
  const tree = useMemo(() => (scan ? (removed.job === job?.id ? removed.list : []).reduce(without, scan.tree) : null), [scan, removed, job?.id])
  const here = tree && (find(tree, trail) ?? tree)
  const path = (names: string[]): string => scan ? [scan.root.replace(/\\$/, ''), ...names].join('\\') + (names.length ? '' : scan.root.length <= 3 ? '\\' : '') : ''
  const chosen = here?.c?.find((c) => c.n === picked && !c.rest)
  const open = (dir: FileInfo | string): void => {
    setTrail([]); setPicked(null)
    void (async () => { const f = typeof dir === 'string' ? (await call('files:describe', [dir]))?.[0] : dir; if (f) void start({}, [f]) })()
  }
  const last = files.at(-1)
  const bin = async (): Promise<void> => {
    if (!chosen) return
    const names = [...trail, chosen.n]
    const went = await call('files:trash', { paths: [path(names)], why: `This frees ${formatBytes(chosen.s)} once the Recycle Bin is emptied.${chosen.c ? ` Everything inside this folder goes with it: ${plural(chosen.f, 'file')}.` : ''}` })
    if (went?.length && job) { setRemoved((r) => ({ job: job.id, list: [...(r.job === job.id ? r.list : []), names] })); setPicked(null) }
  }
  const back = (): void => { useUi.getState().setToolJob(tool.id, null); useUi.setState((s) => ({ toolFiles: { ...s.toolFiles, [tool.id]: [] } })) }
  const go = (names: string[]): void => { setTrail(names); setPicked(null) }

  return (
    <ToolFrame
      tool={tool} savesFiles={false}
      action={scan ? { label: 'Move to the Recycle Bin', disabled: !chosen || isGuarded(path([...trail, chosen.n])), why: chosen ? 'Windows needs this one, so Orrery leaves it alone.' : 'Choose something on the map first.', run: () => void bin() } : { label: 'Map this folder', disabled: !last || job !== undefined, why: last ? undefined : 'Choose a drive or folder.', run: () => { if (last) open(last) } }}
      settings={scan && here ? (
        <>
          <dl className="facts">
            <div><dt>{trail.length ? 'This folder' : 'In all'}</dt><dd className="mono">{formatBytes(here.s)}</dd></div>
            <div><dt>Files</dt><dd className="mono">{here.f.toLocaleString()}</dd></div>
          </dl>
          <div className="field">
            <span className="label">Largest here</span>
            <ul className="largest">
              {(here.c ?? []).slice(0, 12).map((c) => (
                <li key={c.n}><button data-on={c.n === picked} disabled={c.rest} onClick={() => setPicked(c.n)} onDoubleClick={() => { if (c.c) go([...trail, c.n]) }}><span className="truncate" title={c.n}>{c.n}</span><span className="mono">{formatBytes(c.s)}</span><i style={{ '--share': c.s / (here.s || 1) } as CSSProperties} /></button></li>
              ))}
            </ul>
          </div>
          {chosen && <div className="chips"><button className="btn small" onClick={() => void call('files:show', path([...trail, chosen.n]))}><Icon path={GLYPH.folder} size={14} />Show in folder</button>{chosen.c && <button className="btn small" onClick={() => go([...trail, chosen.n])}>Go inside</button>}</div>}
          {scan.closed > 0 && <p className="aside">Windows kept {plural(scan.closed, 'folder')} closed, so the real total is a little higher.</p>}
          <div><button className="btn small" onClick={back}>Map something else</button></div>
        </>
      ) : <p className="aside">Reading a whole drive can take a minute or two. Nothing is changed. Files kept only in the cloud count as nothing, because they take no space here.</p>}
    >
      {job && !scan ? <JobStage job={job} onReset={back} again="Back" /> : here && scan ? (
        <div className="diskmap">
          <nav className="crumbs" aria-label="Where you are">
            {[scan.root, ...trail].map((n, i) => <button key={i} className="btn quiet small" aria-current={i === trail.length} onClick={() => go(trail.slice(0, i))}>{n}</button>)}
          </nav>
          <div className="map" ref={room}><Treemap node={here} room={room} picked={picked} onPick={setPicked} onOpen={(n) => go([...trail, n])} /></div>
        </div>
      ) : (
        <>
          <FolderWell tool={tool} title="What is filling this PC?" text="Drop a folder here, or choose a drive below." />
          <div className="drives">
            {(drives.data ?? []).map((d) => (
              <button key={d.path} className="drive" onClick={() => open(d.path)}>
                <b className="display">{d.path}</b><span className="mono">{formatBytes(d.size - d.free)} used of {formatBytes(d.size)}</span><i style={{ '--share': 1 - d.free / d.size } as CSSProperties} />
              </button>
            ))}
            {last && <button className="btn small" onClick={() => void pickFolder(tool)}>Choose another folder</button>}
          </div>
        </>
      )}
    </ToolFrame>
  )
}

function Treemap({ node, room, picked, onPick, onOpen }: { node: Node; room: React.RefObject<HTMLDivElement | null>; picked: string | null; onPick: (n: string) => void; onOpen: (n: string) => void }) {
  const { width, height } = useRoom(room)
  const boxes = useMemo(() => treemap(node.c ?? [], width, height), [node, width, height])
  return boxes.map(({ node: n, x, y, w, h }, i) => {
    const named = w > 46 && h > 18
    return (
      <button key={n.n} className="plot" data-kind={n.rest ? 'rest' : n.c ? 'folder' : 'file'} data-on={n.n === picked} style={{ left: x, top: y, width: w, height: h, '--shade': i % 5 } as CSSProperties}
        title={`${n.n}, ${formatBytes(n.s)}`} aria-label={named ? undefined : `${n.n}, ${formatBytes(n.s)}${n.c ? ', folder' : ''}`} disabled={n.rest} onClick={() => onPick(n.n)} onDoubleClick={() => { if (n.c) onOpen(n.n) }} onKeyDown={(e) => { if (e.key === 'ArrowRight' && n.c) { e.preventDefault(); onOpen(n.n) } }}>
        {named && <span className="truncate">{n.n}{h > 34 && <small className="mono"> {formatBytes(n.s)}</small>}</span>}{named && n.c && <span className="sr-only">, folder</span>}
        {n.c && w > 60 && h > HEAD + 24 && <span className="inside" aria-hidden="true">{treemap(n.c, w - 8, h - HEAD - 18).filter((b) => b.w > 3 && b.h > 3).slice(0, 60).map((b, j) => <i key={j} style={{ left: b.x, top: b.y, width: b.w, height: b.h }} />)}</span>}
      </button>
    )
  })
}
