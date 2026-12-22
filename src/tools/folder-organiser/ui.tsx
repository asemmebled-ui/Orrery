import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { Segmented } from '../../renderer/components/controls'
import { FolderWell, pickFolder, UndoList } from '../../renderer/components/Folders'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { folderFor, type Loose, type SortBy } from './sort'

export default function Organiser() {
  const { files, job, busy, start } = useTool(tool)
  const [by, setBy] = useState<SortBy>('kind')
  const dir = files.at(-1)
  const got = useQuery<{ files: Loose[]; left: number }>(tool.id, 'look', dir && !job ? { path: dir.path } : null)
  const all = got.loading || got.error ? [] : (got.data?.files ?? [])
  const groups = new Map<string, Loose[]>()
  for (const f of all) { const to = folderFor(f, by); groups.set(to, [...(groups.get(to) ?? []), f]) }
  const list = [...groups].sort((a, b) => (by === 'kind' || by === 'ext' ? b[1].length - a[1].length : b[0].localeCompare(a[0])))
  const done = job?.data as { count?: number; folders?: number; id?: string; undone?: boolean; back?: number } | null
  const reset = (): void => useUi.getState().setToolJob(tool.id, null)
  const undo = (id: string): void => void start({ undo: id }, [])

  return (
    <ToolFrame
      tool={tool} savesFiles={false}
      action={{ label: all.length ? `Sort ${plural(all.length, 'file')}` : 'Sort the folder', disabled: !all.length || busy || job !== undefined, why: !dir ? 'Choose a folder first.' : got.error?.message, run: () => { if (dir) void start({ by }, [dir]) } }}
      settings={
        <>
          <div className="field">
            <span className="label">Sort into folders by</span>
            <Segmented label="Sort by" value={by} onChange={setBy} options={[['kind', 'Type'], ['month', 'Month'], ['year', 'Year'], ['ext', 'Ending']]} />
            <small className="dim">{{ kind: 'Pictures, Videos, Documents and so on.', month: 'A folder for each year, and one for each month inside it. Uses the day a file last changed.', year: 'One folder for each year.', ext: 'One folder for each kind of file, such as PDF or JPG.' }[by]}</small>
          </div>
          <p className="aside">Only loose files move. Folders, shortcuts and unfinished downloads stay where they are, and nothing is ever replaced.</p>
          <UndoList toolId={tool.id} onUndo={undo} after={job?.status === 'done' ? job.id : ''} />
        </>
      }
    >
      {job ? (
        <JobStage job={job} again="Back" onReset={reset} finished={done?.undone ? `${plural(done.back ?? 0, 'file')} put back` : `${plural(done?.count ?? 0, 'file')} sorted into ${plural(done?.folders ?? 0, 'folder')}`}>
          {done?.id && <button className="btn" onClick={() => undo(done.id!)}>Undo</button>}
          {dir && <button className="btn" onClick={() => void call('files:show', dir.path)}><Icon path={GLYPH.folder} size={16} />Show in folder</button>}
        </JobStage>
      ) : !dir ? <FolderWell tool={tool} title="Choose a folder to tidy" text="Drop it here. You see exactly where everything will go before anything moves." /> : (
        <>
          {got.error ? <div className="outcome"><h2 className="display">{got.error.message}</h2><p>{got.error.hint}</p></div> : (
            <div className="sorted">
              {list.map(([name, inside]) => (
                <details key={name} open={list.length <= 4}>
                  <summary><Icon path={GLYPH.folder} size={18} /><b>{name}</b><span className="mono dim">{plural(inside.length, 'file')}, {formatBytes(inside.reduce((n, f) => n + f.size, 0))}</span></summary>
                  <ul>{inside.slice(0, 200).map((f) => <li key={f.name} className="truncate" title={f.name}>{f.name}</li>)}{inside.length > 200 && <li className="dim">and {inside.length - 200} more</li>}</ul>
                </details>
              ))}
              {!got.loading && !all.length && <p className="aside">There are no loose files here. Everything is already in folders.</p>}
            </div>
          )}
          <div className="strip"><span className="truncate" title={dir.path}><Icon path={GLYPH.folder} size={16} /> {dir.path}</span><button className="btn small" onClick={() => void pickFolder(tool)}>Choose another</button>{got.data && got.data.left > 0 && <span className="dim">{plural(got.data.left, 'file')} left alone</span>}</div>
        </>
      )}
    </ToolFrame>
  )
}
