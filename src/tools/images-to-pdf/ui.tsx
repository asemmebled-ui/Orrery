import { useState } from 'react'
import { plural, shortenName } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import { Field, Segmented, Slider } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { SortGrid } from '../../renderer/components/SortGrid'
import { EmptyWell, JobStage, pickInto, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { bindOptions, place, type BindOptions } from './options'

export default function Bind() {
  const { files, job, busy, start } = useTool(tool)
  const [o, setO] = useState<BindOptions>({ paper: 'a4', way: 'auto', margin: 10, name: '' })
  const set = (patch: Partial<BindOptions>): void => setO((x) => ({ ...x, ...patch }))
  const first = files[0]?.name.replace(/\.[^.]+$/, '') ?? ''
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Bind ${plural(files.length, 'picture')}` : 'Bind', disabled: busy || !files.length, why: files.length ? undefined : 'Add a picture first.', run: () => void start(o) }}
      settings={
        <>
          <Field label="Page size">
            {(id) => (
              <select id={id} className="input" value={o.paper} onChange={(e) => set({ paper: e.target.value as BindOptions['paper'], margin: e.target.value === 'fit' ? 0 : o.margin })}>
                <option value="a4">A4</option><option value="letter">US Letter</option><option value="legal">US Legal</option><option value="a3">A3</option><option value="a5">A5</option><option value="fit">Same shape as each picture</option>
              </select>
            )}
          </Field>
          {o.paper !== 'fit' && <Segmented label="Direction" value={o.way} onChange={(way) => set({ way })} options={[['auto', 'Automatic'], ['upright', 'Upright'], ['wide', 'Sideways']]} />}
          <Slider label="Margin" unit=" mm" min={0} max={50} value={o.margin} onChange={(margin) => set({ margin })} onReset={() => set({ margin: 10 })} />
          <Field label="Name of the PDF">{(id) => <input id={id} className="input" spellCheck={false} maxLength={150} placeholder={shortenName(files.length > 1 ? `${first} and ${files.length - 1} more` : first, 34)} value={o.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
          {files.length > 1 && <div><button className="btn small" onClick={() => useUi.setState((s) => ({ toolFiles: { ...s.toolFiles, [tool.id]: [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) } }))}>Sort by name</button></div>}
          <Presets toolId={tool.id} options={{ ...o, name: '' }} onLoad={(saved) => { const got = bindOptions.safeParse(saved); if (got.success) setO({ ...got.data, name: o.name }) }} />
          <p className="aside">Drag a page to move it, or focus it and press Ctrl with an arrow. Ordinary JPG photos go in untouched, so they lose nothing.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add pictures to bind" /> : (
        <div className="grid-scroll">
          <SortGrid items={files} label="Pages in order" tile={178} onRemove={(f) => useUi.getState().removeToolFile(tool.id, f.path)} keyOf={(f) => f.path} nameOf={(f, i) => `${f.name}, page ${i + 1} of ${files.length}`} onMove={(a, b) => useUi.getState().moveToolFile(tool.id, a, b)}>
            {(f, i) => <Leaf file={f} index={i} o={o} />}
          </SortGrid>
          <button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button>
        </div>
      )}
    </ToolFrame>
  )
}

function Leaf({ file, index, o }: { file: FileInfo; index: number; o: BindOptions }) {
  const { url, problem } = usePreview(tool.id, file)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [broken, setBroken] = useState(false)
  const at = place(size ?? { width: 3, height: 4 }, o)
  const [w, h] = at.page
  const share = (v: number, of: number): string => `${(v / of) * 100}%`
  const bad = broken || problem
  return (
    <>
      <span className="leaf wide">
        <span className="paper" style={{ aspectRatio: `${w} / ${h}`, ...(w > h ? { width: '100%' } : { height: '100%' }) }}>
          {bad ? <span className="spoilt">Cannot be read</span> : url && (
            <img
              src={url} alt="" draggable={false} decoding="async" onError={() => setBroken(true)} onLoad={(e) => setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
              style={{ left: share(at.x, w), top: share(h - at.y - at.height, h), width: share(at.width, w), height: share(at.height, h) }}
            />
          )}
        </span>
      </span>
      <span className="caption"><span className="mono">{index + 1}</span><span className="truncate" title={file.path}>{shortenName(file.name, 18)}</span></span>
    </>
  )
}
