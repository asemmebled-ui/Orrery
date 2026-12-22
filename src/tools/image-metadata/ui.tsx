import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { Segmented } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { PictureFit } from '../../renderer/components/Picture'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { copyText } from '../../renderer/components/Words'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import type { Details } from './options'

const degrees = (v: number, plus: string, minus: string): string => `${Math.abs(v).toFixed(5)}° ${v < 0 ? minus : plus}`

export default function Metadata() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const preview = usePreview(tool.id, current)
  const [what, setWhat] = useState<'all' | 'place'>('all')
  const got = useQuery<Details>(tool.id, 'look', current && !job ? { path: current.path } : null)
  const d = got.data?.of === current?.path ? got.data : undefined
  const place = Boolean(d?.where) || Boolean(d?.list.some((x) => x.place))
  const none = files.length === 1 && d !== undefined && !d.extra && (what === 'all' ? !d.list.length : !place)
  const groups = d ? [...new Set(d.list.map((x) => x.group))] : []
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length > 1 ? `Clean ${files.length} pictures` : what === 'all' ? 'Save a clean copy' : 'Save without the location', disabled: busy || !files.length || none || (files.length === 1 && got.error !== null), why: !files.length ? 'Add a picture first.' : (got.error?.message ?? (what === 'all' ? 'This picture holds no hidden details.' : 'This picture does not say where it was taken.')), run: () => void start({ what }) }}
      settings={
        <>
          <div className="field"><span className="label">Remove</span><Segmented label="Remove" value={what} onChange={setWhat} options={[['all', 'Everything'], ['place', 'Only the location']]} /></div>
          <p className="aside">{what === 'all' ? 'Removes the camera, time, place, author, editing notes and hidden thumbnail. The colour profile and which way up it goes stay, because the picture needs them.' : 'Keeps the camera and time. A clip hidden after the picture also goes, because it can hold the location too.'}</p>
          <p className="aside">The picture itself is not compressed again, so it loses no quality. TIFF files are the exception: they are saved afresh, exactly, with everything removed.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a photo to look inside" /> : (
        <>
          {got.error ? <div className="outcome"><h2 className="display">{got.error.message}</h2><p>{got.error.hint}</p></div> : (
            <div className="inspect">
              <PictureFit key={current.path} url={preview.url} alt={current.name} />
              <div className="details" tabIndex={0} aria-label="What this picture holds">
                {!d ? <p className="dim">Looking inside</p> : (
                  <>
                    {place && (
                      <div className="alert" role="status">
                        <h2 className="display">This picture says where it was taken</h2>
                        {d.where && <p><span className="mono selectable">{degrees(d.where.lat, 'N', 'S')}, {degrees(d.where.lon, 'E', 'W')}</span> <button className="btn quiet small" onClick={() => void copyText(`${d.where!.lat}, ${d.where!.lon}`)}><Icon path={GLYPH.copy} size={14} />Copy</button></p>}
                        <p>Anyone you send it to can read this.</p>
                      </div>
                    )}
                    {d.extra > 0 && <p className="verdict" data-tone="bad">{formatBytes(d.extra)} of extra data follows the picture. On phones this is often a short clip.</p>}
                    {!d.list.length && !d.extra && <div className="outcome"><h2 className="display">Nothing hidden here</h2><p>No camera, time, place or author details were found.</p></div>}
                    {groups.map((g) => (
                      <section key={g} data-place={g === 'Place'}>
                        <h3>{g}</h3>
                        <dl>{d.list.filter((x) => x.group === g).map((x, i) => <div key={i}><dt>{x.name}</dt><dd className="selectable">{x.value}</dd></div>)}</dl>
                      </section>
                    ))}
                    {d.list.length > 0 && <p className="aside">{plural(d.list.length, 'detail')} in all.</p>}
                  </>
                )}
              </div>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
