import { useRef, useState } from 'react'
import type { DownloadOptions, Languages, Listed, Listing, PlaylistOptions, SOUNDS } from '../../shared/download'
import { plural } from '../../shared/format'
import { acceptsUrl, parseWebUrl } from '../../shared/manifest'
import { formatTime } from '../../shared/time'
import { Check, Field, Segmented } from '../../renderer/components/controls'
import { Dial } from '../../renderer/components/Dial'
import { LinkBar, LookError, Queue, RES_LABEL, SignIn, SOUND_NOTES, UpdateLine } from '../../renderer/components/Downloader'
import { Icon } from '../../renderer/components/Icon'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { tick } from '../../renderer/lib/sound'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'

type Take = 'video' | 'sound' | 'none'
const NOTHING: Listed[] = []
/** Covers are asked for in groups, so a long list appears at once. */
const GROUP = 24

export default function Playlists() {
  const url = useUi((s) => s.toolUrl[tool.id] ?? '')
  const jobs = useUi((s) => s.jobs).filter((j) => j.toolId === tool.id)
  const [take, setTake] = useState<Take>('video')
  const [sound, setSound] = useState<(typeof SOUNDS)[number]>('mp3')
  const [res, setRes] = useState<number | null>(1080)
  const [subs, setSubs] = useState(false)
  const [language, setLanguage] = useState<string | null>(null)
  const [thumbs, setThumbs] = useState(false)
  const [numbered, setNumbered] = useState(true)
  const [browser, setBrowser] = useState<DownloadOptions['browser']>(null)
  const [skipped, setSkipped] = useState<{ url: string; items: ReadonlySet<number> }>({ url: '', items: new Set() })
  const [find, setFind] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const { setToolUrl } = useUi.getState()

  const parsed = parseWebUrl(url)
  const fits = parsed !== null && acceptsUrl(tool, parsed)
  const look = useQuery<Listing>(tool.id, 'list', fits ? { url: parsed.href, browser } : null, 300)
  const list = !look.loading && !look.error ? look.data : undefined
  const items = list?.items ?? NOTHING
  const left = skipped.url === url ? skipped.items : new Set<number>()
  const chosen = items.filter((i) => !left.has(i.index) && !i.live)
  const shown = find.trim() ? items.filter((i) => i.title.toLowerCase().includes(find.trim().toLowerCase())) : items
  const first = chosen[0]
  const langs = useQuery<Languages>(tool.id, 'languages', subs && first ? { url: first.page, browser } : null, 250)
  const known = !langs.loading && !langs.error ? langs.data : undefined
  const every = known ? [...known.written.map((l) => ({ ...l, auto: false })), ...known.auto.filter((a) => !known.written.some((w) => w.code === a.code)).map((l) => ({ ...l, auto: true }))] : []
  const lang = every.find((l) => l.code === language) ?? every.find((l) => /^en\b/.test(l.code)) ?? every[0]
  const set = (change: (s: Set<number>) => void): void => { const next = new Set(left); change(next); setSkipped({ url, items: next }) }
  const nothing = take === 'none' && !subs && !thumbs

  const run = async (): Promise<void> => {
    if (!parsed || !chosen.length || nothing || (subs && !lang)) return
    tick()
    const options: PlaylistOptions = {
      url: parsed.href, picks: chosen.map(({ index, id, title }) => ({ index, id: id.slice(0, 300), title: title.slice(0, 500) })), take: take === 'sound' ? sound : take, res: take === 'video' ? res : null,
      subs: subs ? lang!.code : null, auto: subs && lang!.auto, thumbs, numbered, list: list!.title.slice(0, 300), browser
    }
    if (await call('jobs:start', { toolId: tool.id, files: [], options, title: (chosen.length > 1 && list!.title ? list!.title : chosen[0]!.title).slice(0, 300) })) {
      setToolUrl(tool.id, '')
      field.current?.focus()
    }
  }

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: chosen.length > 1 ? `Save ${plural(chosen.length, 'item')}` : 'Save', disabled: !chosen.length || nothing || (subs && !lang),
        why: !fits ? 'Paste a link first.' : look.loading ? 'Reading the list.' : list && !chosen.length ? 'Choose at least one item.' : nothing ? 'Choose something to save.' : subs && !lang ? (langs.loading ? 'Looking for subtitles.' : 'The first chosen item has no subtitles.') : undefined,
        run: () => void run()
      }}
      settings={
        <>
          <div className="field">
            <span className="label">Save</span>
            <Segmented label="Save" value={take} onChange={setTake} options={[['video', 'Video'], ['sound', 'Sound'], ['none', 'Extras only']]} />
          </div>
          {take === 'video' && (
            <Field label="Resolution" hint="Items that do not come this large are saved at their best.">
              {(id) => (
                <select id={id} className="input" value={res ?? ''} onChange={(e) => setRes(Number(e.target.value) || null)}>
                  <option value="">Best available</option>
                  {[2160, 1440, 1080, 720, 480, 360].map((r) => <option key={r} value={r}>Up to {RES_LABEL[r] ?? `${r}p`}</option>)}
                </select>
              )}
            </Field>
          )}
          {take === 'sound' && (
            <div className="field">
              <Segmented label="Sound format" value={sound} onChange={setSound} options={[['mp3', 'MP3'], ['m4a', 'M4A'], ['opus', 'Opus'], ['flac', 'FLAC']]} />
              <small className="dim">{SOUND_NOTES[sound]}</small>
            </div>
          )}
          <Check checked={subs} onChange={setSubs} note="Saved as SRT files.">Subtitles</Check>
          {subs && first && (
            <Field label="Language" hint={langs.error ? langs.error.message : known && !every.length ? 'The first chosen item has none.' : lang?.auto ? 'Made by a machine, so expect mistakes.' : 'Taken from the first chosen item. Items without this language are named at the end.'}>
              {(id) => (
                <select id={id} className="input" value={lang?.code ?? ''} disabled={!every.length} onChange={(e) => setLanguage(e.target.value)}>
                  {!every.length && <option value="">{langs.loading ? 'Looking' : 'None found'}</option>}
                  {every.map((l) => <option key={l.code} value={l.code}>{l.name}{l.auto ? ', automatic' : ''}</option>)}
                </select>
              )}
            </Field>
          )}
          <Check checked={thumbs} onChange={setThumbs} note="The full-size picture, as JPG.">Thumbnails</Check>
          {items.length > 1 && <Check checked={numbered} onChange={setNumbered} note="01, 02 and so on, so files sort in the list's order.">Number the files</Check>}
          <SignIn value={browser} onChange={setBrowser} />
          <UpdateLine tool={tool} />
        </>
      }
    >
      <div className="download">
        <LinkBar ref={field} label="Link" placeholder="Paste a link to a playlist, a channel or one video" value={url} wrong={url !== '' && !fits} onChange={(v) => { setFind(''); setToolUrl(tool.id, v) }} onEnter={() => void run()} />
        {url !== '' && !fits && <p className="aside">That is not a link. It should start with https://</p>}
        {fits && look.loading && <div className="found" aria-live="polite"><Dial progress={null} status="running" size={64} /><p>Reading the list. A long one takes a while.</p></div>}
        {fits && !look.loading && look.error && <LookError error={look.error} />}
        {fits && list && (
          <section className="listing" aria-label="Items">
            <header>
              <div>
                <h2 className="display">{list.title || items[0]!.title}</h2>
                <p className="dim">{chosen.length} of {plural(items.length, 'item')} chosen.{list.total > items.length && ` The list has ${list.total}. Only the first ${items.length} are shown.`}</p>
              </div>
              {items.length > 1 && (
                <div className="row">
                  <button className="btn small" onClick={() => set((s) => { for (const i of shown) s.delete(i.index) })}>All</button>
                  <button className="btn small" onClick={() => set((s) => { for (const i of shown) s.add(i.index) })}>None</button>
                  {items.length > 12 && <input className="input" type="search" aria-label="Find in this list" placeholder="Find in this list" value={find} onChange={(e) => setFind(e.target.value)} />}
                </div>
              )}
            </header>
            {Array.from({ length: Math.ceil(shown.length / GROUP) }, (_, g) => (
              <Rows key={`${url} ${find} ${g}`} items={shown.slice(g * GROUP, (g + 1) * GROUP)} covers={g < 4} left={left} onToggle={(i, on) => set((s) => { if (on) s.delete(i); else s.add(i) })} />
            ))}
            {!shown.length && <p className="aside">Nothing here has that in its title.</p>}
          </section>
        )}
        {jobs.length > 0 ? <Queue jobs={jobs} /> : !url && (
          <div className="well"><span className="figure"><Icon path={tool.icon} size={58} /></span><h2 className="display">Paste a link to a list</h2><p>Pick what you want from a playlist or channel. For a single video, save only its subtitles or thumbnail.</p></div>
        )}
      </div>
    </ToolFrame>
  )
}

function Rows({ items, covers, left, onToggle }: { items: Listed[]; covers: boolean; left: ReadonlySet<number>; onToggle: (index: number, on: boolean) => void }) {
  const got = useQuery<(number | null)[]>(tool.id, 'covers', covers ? { urls: items.map((i) => i.cover) } : null)
  return (
    <ul>
      {items.map((item, n) => {
        const at = got.data?.[n]
        return (
          <li key={item.index}>
            <span className="mono dim">{item.index}</span>
            <span className="art">{at !== null && at !== undefined && got.files[at] && <img src={got.files[at].url} alt="" />}</span>
            <Check checked={!left.has(item.index) && !item.live} onChange={(on) => onToggle(item.index, on)} note={item.live ? 'Live now, so it cannot be saved yet.' : undefined}>{item.title}</Check>
            <span className="mono dim">{item.duration ? formatTime(item.duration, 0) : ''}</span>
          </li>
        )
      })}
    </ul>
  )
}
