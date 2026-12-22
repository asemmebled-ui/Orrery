import { useMemo, useState } from 'react'
import { CATEGORIES } from '../../shared/categories'
import { takes, type ToolManifest } from '../../shared/manifest'
import { plural } from '../../shared/format'
import { searchTools } from '../../shared/search'
import { GLYPH, Icon } from '../components/Icon'
import { builtTools, isBuilt, toolById, tools } from '../lib/registry'
import { tick } from '../lib/sound'
import { call, useUi } from '../lib/store'

export function ListView() {
  const [filter, setFilter] = useState('')
  const held = useUi((s) => s.held)
  const usage = useUi((s) => s.app.usage)
  const favourites = useUi((s) => s.app.favourites)

  const usable = held.length ? tools.filter((t) => isBuilt(t.id) && held.some((f) => takes(t, f))) : tools
  const matches = filter.trim() ? searchTools(usable, filter, { isBuilt, usage: (id) => usage[id]?.count ?? 0 }) : null
  const recent = useMemo(() => Object.entries(usage).sort((a, b) => b[1].last - a[1].last).map(([id]) => toolById(id)).filter((t) => t !== undefined).slice(0, 5), [usage])
  const starred = favourites.map(toolById).filter((t) => t !== undefined)
  const row = (t: ToolManifest) => <Row key={t.id} tool={t} favourite={favourites.includes(t.id)} />

  return (
    <div className="list">
      <div className="filter">
        <input className="input" type="search" placeholder="Filter tools" aria-label="Filter tools" value={filter} onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => {
            const first = matches?.find((t) => isBuilt(t.id))
            if (e.key === 'Enter' && first) open(first)
          }} />
        {!held.length && builtTools.length < tools.length && <span className="dim">{builtTools.length} of {tools.length} tools built. A ring marks one that is still to come.</span>}
        {held.length > 0 && <><span>Showing tools for {held.length === 1 ? held[0]!.name : plural(held.length, 'file')}</span><button className="btn small" onClick={() => useUi.getState().hold([])}>Show all</button></>}
      </div>
      {matches ? (
        matches.length ? <div className="shelf">{matches.map(row)}</div> : <p className="dim">No tool matches “{filter}”. Try the job in plain words, such as “make smaller”.</p>
      ) : (
        <div className="catalogue">
          {!held.length && starred.length > 0 && <section><h2 className="display">Favourites</h2>{starred.map(row)}</section>}
          {!held.length && recent.length > 0 && <section><h2 className="display">Recent</h2>{recent.map(row)}</section>}
          {CATEGORIES.map((c) => {
            const members = usable.filter((t) => t.category === c.id)
            return members.length > 0 && (
              <section key={c.id}>
                <h2 className="display">{c.name}<small className="display-alt">{c.figureName}</small></h2>
                {members.map(row)}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

function open(tool: ToolManifest): void {
  tick()
  const { held, openTool } = useUi.getState()
  openTool(tool.id, held.filter((f) => takes(tool, f)))
}

export function Row({ tool, favourite }: { tool: ToolManifest; favourite: boolean }) {
  const built = isBuilt(tool.id)
  const hint = (id: string | null) => () => useUi.setState({ hinted: id })
  return (
    <div className="entry-row" data-built={built} onPointerEnter={hint(tool.id)} onPointerLeave={hint(null)}>
      <button className="open" data-tool={tool.id} aria-disabled={!built} onClick={() => built && open(tool)} onFocus={hint(tool.id)} onBlur={hint(null)}>
        <span className="no mono">{String(tool.number).padStart(2, '0')}</span>
        <Icon path={tool.icon} size={19} />
        <span className="truncate">{tool.name}</span>
      </button>
      {!built ? <span className="unbuilt" role="img" aria-label="Not built yet" title="Not built yet" /> : (
        <button className="fav-btn" aria-pressed={favourite} aria-label={`Favourite ${tool.name}`} title="Favourite" onClick={() => void call('favourite:toggle', tool.id)}>
          <Icon path={GLYPH.favourite} size={16} />
        </button>
      )}
    </div>
  )
}
