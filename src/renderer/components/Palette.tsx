import { useEffect, useMemo, useRef, useState } from 'react'
import { categoryById } from '../../shared/categories'
import { acceptsUrl, parseWebUrl, takes } from '../../shared/manifest'
import { searchTools } from '../../shared/search'
import { THEMES } from '../../shared/state'
import { builtTools, isBuilt, tools } from '../lib/registry'
import { tick } from '../lib/sound'
import { patchSettings, useUi } from '../lib/store'
import { GLYPH, Icon } from './Icon'

interface Item { key: string; name: string; about: string; tag: string; icon: string; disabled?: boolean; run: () => void }

export function Palette() {
  const [query, setQuery] = useState(() => useUi.getState().palette.query)
  const [index, setIndex] = useState(0)
  const usage = useUi((s) => s.app.usage)
  const held = useUi((s) => s.held)
  const list = useRef<HTMLDivElement>(null)
  const close = (): void => useUi.setState({ palette: { open: false, query: '' } })

  const { heading, items } = useMemo(() => {
    const uses = (id: string): number => usage[id]?.count ?? 0
    const link = parseWebUrl(query)
    const toItem = (t: (typeof tools)[number]): Item => ({
      key: t.id, name: t.name, about: t.description, icon: t.icon, disabled: !isBuilt(t.id),
      tag: isBuilt(t.id) ? categoryById(t.category).name : 'Not built yet',
      run: () => useUi.getState().openTool(t.id, held.filter((f) => takes(t, f)), link && acceptsUrl(t, link) ? link.href : undefined)
    })
    const pool = held.length ? builtTools.filter((t) => held.some((f) => takes(t, f))) : tools
    if (!query.trim()) {
      const recent = held.length ? pool : [...builtTools].sort((a, b) => (usage[b.id]?.last ?? 0) - (usage[a.id]?.last ?? 0) || uses(b.id) - uses(a.id)).slice(0, 8)
      return { heading: held.length ? 'Tools for the files you are holding' : 'Ready to use', items: recent.map(toItem) }
    }
    const { settings } = useUi.getState().app
    const commands: Item[] = [
      { key: 'c-settings', name: 'Settings', about: 'Theme, output folder, hotkeys', tag: 'Command', icon: GLYPH.settings, run: () => useUi.getState().go({ screen: 'settings' }) },
      { key: 'c-view', name: settings.homeView === 'chart' ? 'Show the list view' : 'Show the star chart', about: 'Switch the home screen', tag: 'Command', icon: settings.homeView === 'chart' ? GLYPH.list : GLYPH.chart, run: () => { patchSettings({ homeView: settings.homeView === 'chart' ? 'list' : 'chart' }); useUi.getState().go({ screen: 'home' }) } },
      ...THEMES.map((t) => ({ key: `c-${t.id}`, name: `Theme: ${t.name}`, about: t.note, tag: 'Command', icon: GLYPH.theme, run: () => patchSettings({ theme: t.id }) }))
    ]
    const q = query.trim().toLowerCase()
    const url = parseWebUrl(query)
    return {
      heading: url ? `Link from ${url.hostname}` : '',
      items: [...searchTools(pool, query, { isBuilt, usage: uses }).slice(0, 12).map(toItem), ...(url ? [] : commands.filter((c) => q.length > 1 && c.name.toLowerCase().includes(q)))]
    }
  }, [query, usage, held])

  // Start on something that can actually be opened.
  const usable = items.flatMap((it, i) => (it.disabled ? [] : [i]))
  const selected = usable.includes(index) ? index : (usable[0] ?? -1)
  const move = (step: number): void => {
    if (usable.length) setIndex(usable[(usable.indexOf(selected) + step + usable.length) % usable.length]!)
  }
  const run = (item: Item | undefined): void => {
    if (!item || item.disabled) return
    tick()
    close()
    item.run()
  }
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="entry">
          <Icon path={GLYPH.search} />
          <input
            autoFocus role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={selected >= 0 ? `opt-${selected}` : undefined} aria-label="Search tools"
            placeholder="What do you need to do? Or paste a link" spellCheck={false} value={query}
            onChange={(e) => { setQuery(e.target.value); setIndex(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
              else if (e.key === 'Enter') { e.preventDefault(); run(items[selected]) }
              else if (e.key === 'Tab') e.preventDefault()
            }}
          />
          <kbd>Esc</kbd>
        </div>
        {items.length ? (
          <div role="listbox" id="palette-list" aria-label="Results" ref={list}>
            {heading && <div className="group">{heading}</div>}
            {items.map((it, i) => (
              <div key={it.key} id={`opt-${i}`} className="option" role="option" aria-selected={i === selected} aria-disabled={it.disabled ?? false} onPointerMove={() => { if (!it.disabled) setIndex(i) }} onClick={() => run(it)}>
                <Icon path={it.icon} />
                <span className="name">{it.name}</span>
                <span className="about truncate">{it.about}</span>
                <span className="tag">{it.tag}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="none">{parseWebUrl(query) ? 'No tool can use this link.' : 'Nothing matches. Try the job in plain words, such as “make smaller”.'}</p>
        )}
      </div>
    </div>
  )
}
