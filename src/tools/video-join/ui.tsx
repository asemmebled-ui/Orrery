import { useState } from 'react'
import { plural, shortenName } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import type { Media } from '../../shared/media'
import { formatTime } from '../../shared/time'
import { Check, Segmented } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EncodeSettings } from '../../renderer/components/Media'
import { SortGrid } from '../../renderer/components/SortGrid'
import { EmptyWell, JobStage, pickInto, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { joinOptions, joinedSize, MOST, type JoinOptions } from './options'

export default function Join() {
  const { files, job, busy, start } = useTool(tool)
  const [o, setO] = useState<JoinOptions>({ frame: 'largest', fill: 'bars', fast: true, quality: 'good', card: true })
  const set = (patch: Partial<JoinOptions>): void => setO((x) => ({ ...x, ...patch }))
  const { removeToolFile, moveToolFile, setToolJob } = useUi.getState()
  const got = useQuery<{ media: (Media | null)[]; same: boolean }>(tool.id, 'all', files.length && files.length <= MOST ? { paths: files.map((f) => f.path) } : null)
  const known = !got.loading ? got.data : undefined
  const good = known?.media.filter((m): m is Media => m !== null) ?? []
  const bad = known ? files.filter((_, i) => !known.media[i]) : []
  const quick = known?.same === true && o.fast
  const size = good.length ? joinedSize(good, o) : null
  const total = good.reduce((n, m) => n + m.duration, 0)

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length > 1 ? `Join ${plural(files.length, 'clip')}` : 'Join', disabled: files.length < 2 || files.length > MOST || busy || !known || bad.length > 0, run: () => void start(o),
        why: files.length < 2 ? 'Add at least two clips.' : files.length > MOST ? `Up to ${MOST} clips can be joined at once.` : bad.length ? `"${shortenName(bad[0]!.name, 30)}" could not be read. Take it out first.` : undefined
      }}
      settings={
        <>
          {known?.same && files.length > 1 && <Check checked={o.fast} onChange={(fast) => set({ fast })} note="These clips match, so nothing needs encoding. It takes seconds and loses nothing.">Join them as they are</Check>}
          {!quick && (
            <>
              <div className="field">
                <span className="label">Picture size</span>
                <Segmented label="Picture size" value={o.frame} onChange={(frame) => set({ frame })} options={[['largest', 'Largest clip'], ['first', 'First clip']]} />
              </div>
              <div className="field">
                <span className="label">Clips of another shape</span>
                <Segmented label="Clips of another shape" value={o.fill} onChange={(fill) => set({ fill })} options={[['bars', 'Black bars'], ['crop', 'Fill and crop']]} />
              </div>
              <EncodeSettings toolId={tool.id} quality={o.quality} card={o.card} onQuality={(quality) => set({ quality })} onCard={(card) => set({ card })} />
            </>
          )}
          <dl className="facts">
            <div><dt>Length</dt><dd className="mono">{good.length ? formatTime(total, 1) : ''}</dd></div>
            <div><dt>Picture</dt><dd className="mono">{size ? `${size.width} × ${size.height}, ${Math.round(size.fps)} fps` : ''}</dd></div>
          </dl>
          <Presets toolId={tool.id} options={{ ...o }} onLoad={(saved) => { const got = joinOptions.safeParse(saved); if (got.success) setO(got.data) }} />
          <p className="aside">Drag a clip to move it, or focus it and press Ctrl with an arrow.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add clips to join" /> : (
        <div className="grid-scroll">
          <SortGrid items={files} label="Clips in order" keyOf={(f) => f.path} nameOf={(f, i) => `${i + 1}, ${f.name}`} tile={210} onRemove={(f) => removeToolFile(tool.id, f.path)} onMove={(from, to) => moveToolFile(tool.id, from, to)}>
            {(f, i) => <Clip file={f} media={known?.media[i]} place={i + 1} />}
          </SortGrid>
          <button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button>
        </div>
      )}
    </ToolFrame>
  )
}

function Clip({ file, media, place }: { file: FileInfo; media: Media | null | undefined; place: number }) {
  const shot = useQuery(tool.id, 'frame', media ? { path: file.path, at: Math.min(1, media.duration * 0.1) } : null)
  return (
    <>
      {media === null ? <span className="shot spoiled">Cannot be read</span> : shot.files[0] ? <img className="shot" src={shot.files[0].url} alt="" draggable={false} /> : <span className="shot" />}
      <span className="caption">
        <b className="mono">{place}</b>
        <span className="truncate" title={file.path}>{file.name}<small className="mono"> {media ? formatTime(media.duration, 1) : ''}</small></span>
      </span>
    </>
  )
}
