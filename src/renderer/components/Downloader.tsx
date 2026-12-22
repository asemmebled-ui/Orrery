import { useEffect, useRef, useState, type Ref } from 'react'
import { BROWSERS, choiceLook, type Clip, type DownloadOptions, type SOUNDS } from '../../shared/download'
import { formatBytes, plural, shortenName } from '../../shared/format'
import type { FileInfo, JobError, JobView } from '../../shared/ipc'
import { acceptsUrl, parseWebUrl, type ToolManifest } from '../../shared/manifest'
import { formatTime } from '../../shared/time'
import { useQuery } from '../lib/query'
import { tick } from '../lib/sound'
import { call, useUi } from '../lib/store'
import { Check, Field, Segmented } from './controls'
import { Dial } from './Dial'
import { GLYPH, Icon } from './Icon'
import { OutputActions, Presets, ToolFrame } from './ToolFrame'

const NAMES: Record<(typeof BROWSERS)[number], string> = { firefox: 'Firefox', edge: 'Microsoft Edge', chrome: 'Google Chrome', brave: 'Brave', opera: 'Opera', vivaldi: 'Vivaldi' }
export const RES_LABEL: Record<number, string> = { 4320: '8K', 2160: '4K', 1440: '1440p (2K)' }
const isLive = (j: JobView): boolean => j.status === 'queued' || j.status === 'running'

export const SOUND_NOTES: Record<(typeof SOUNDS)[number], string> = {
  mp3: 'Plays everywhere. The sound is converted, which loses a little.', m4a: 'Keeps the original sound when the site offers it. Plays on nearly everything.',
  opus: 'Usually the best sound a site has, kept as it is. Some older players and iPhones cannot open it.', flac: 'A large file. Sites only have compressed sound, so it is no better than Opus or M4A.'
}

/** Paste a link, see what it is, choose a size, and queue it. Shared by every video download tool. */
export function Downloader({ tool, site = '', example, sound = false }: { tool: ToolManifest; /** Left out when any site will do. */ site?: string; example: string; /** Only takes sound, with tags. */ sound?: boolean }) {
  const url = useUi((s) => s.toolUrl[tool.id] ?? '')
  const all = useUi((s) => s.jobs)
  const jobs = all.filter((j) => j.toolId === tool.id)
  const [kind, setKind] = useState<DownloadOptions['kind']>(sound ? 'mp3' : 'video')
  const [limit, setLimit] = useState(1080)
  const [browser, setBrowser] = useState<DownloadOptions['browser']>(null)
  const [skipped, setSkipped] = useState<{ url: string; items: number[] }>({ url: '', items: [] })
  const [cover, setCover] = useState(true)
  const [words, setWords] = useState<{ url: string; title?: string; artist?: string; album?: string }>({ url: '' })
  const link = site ? `${site === 'X' ? 'an' : 'a'} ${site} link` : 'a link'
  const thing = sound ? 'track' : 'video'
  const field = useRef<HTMLInputElement>(null)
  const { setToolUrl } = useUi.getState()

  const parsed = parseWebUrl(url)
  const fits = parsed !== null && acceptsUrl(tool, parsed)
  const look = useQuery<Clip[]>(tool.id, 'look', fits ? { url: parsed.href, browser } : null, 300)
  const clips = !look.loading && !look.error ? look.data : undefined
  const left = skipped.url === url ? skipped.items : []
  const chosen = clips?.filter((c) => !left.includes(c.index)) ?? []
  const heights = clips?.[0]?.heights ?? []
  const res = (heights.find((h) => h.res <= limit) ?? heights.at(-1))?.res ?? null
  const live = chosen.some((c) => c.live)
  const mine = words.url === url ? words : { url }
  const tags = { title: mine.title ?? (clips?.[0]?.track || clips?.[0]?.title) ?? '', artist: mine.artist ?? clips?.[0]?.artist ?? '', album: mine.album ?? clips?.[0]?.album ?? '' }

  const run = async (): Promise<void> => {
    if (!parsed || !clips?.length) return
    tick()
    const options: DownloadOptions = { url: parsed.href, kind, res: kind === 'video' ? res : null, items: clips.length > 1 ? chosen.map((c) => c.index) : null, browser, tags: !sound ? null : clips.length > 1 ? { cover, title: '', artist: '', album: '' } : { cover, ...tags } }
    if (await call('jobs:start', { toolId: tool.id, files: [], options, title: (sound && clips.length === 1 && tags.title.trim() ? tags.title : chosen[0]!.title).slice(0, 300) })) {
      // Ready for the next link straight away.
      setToolUrl(tool.id, '')
      field.current?.focus()
    }
  }

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: chosen.length > 1 ? `Download ${chosen.length} ${thing}s` : 'Download', disabled: !chosen.length || live,
        why: live ? 'This is live now. Wait until it has ended.' : clips && !chosen.length ? `Choose at least one ${thing}.` : !fits ? `Paste ${link} first.` : look.loading ? 'Looking it up.' : undefined,
        run: () => void run()
      }}
      settings={
        <>
          <div className="field">
            <span className="label">Save as</span>
            <Segmented label="Save as" value={kind} onChange={setKind} options={sound ? [['mp3', 'MP3'], ['m4a', 'M4A'], ['opus', 'Opus'], ['flac', 'FLAC']] : [['video', 'Video'], ['m4a', 'M4A sound'], ['mp3', 'MP3 sound']]} />
            {sound && kind !== 'video' && <small className="dim">{SOUND_NOTES[kind]}</small>}
          </div>
          {kind === 'video' ? (
            <Field label="Resolution" hint={res && res > 1080 ? 'Above 1080p, sites use newer formats that some older players cannot open.' : 'Saved as MP4, which plays almost everywhere.'}>
              {(id) => (
                <select id={id} className="input" value={res ?? ''} disabled={!heights.length} onChange={(e) => setLimit(Number(e.target.value))}>
                  {!heights.length && <option value="">{clips ? 'Best available' : 'Paste a link to see sizes'}</option>}
                  {heights.map((h) => <option key={h.res} value={h.res}>{`${RES_LABEL[h.res] ?? `${h.res}p`}${h.size ? `, about ${formatBytes(h.size)}` : ''}`}</option>)}
                </select>
              )}
            </Field>
          ) : sound ? (
            <>
              <Check checked={cover} onChange={setCover} note="Cut to a square and stored inside the file.">Cover art</Check>
              {clips && clips.length > 1 ? <p className="aside">Each track keeps the names the site gives it.</p> : (['title', 'artist', 'album'] as const).map((k) => (
                <Field key={k} label={{ title: 'Title', artist: 'Artist', album: 'Album' }[k]}>
                  {(id) => <input id={id} className="input" maxLength={300} spellCheck={false} disabled={!clips} value={tags[k]} onChange={(e) => setWords({ ...mine, [k]: e.target.value })} />}
                </Field>
              ))}
            </>
          ) : <p className="aside">{kind === 'm4a' ? 'Keeps the original sound without converting it again, when the site offers it.' : 'Converted for players that only take MP3. M4A sounds slightly better.'}</p>}
          {/* The sign-in choice is left out on purpose: it should be made each time. */}
          <Presets toolId={tool.id} options={{ kind, limit, cover }} onLoad={(saved) => { const got = choiceLook.safeParse(saved); if (got.success && (got.data.kind === 'video') !== sound) { setKind(got.data.kind); setLimit(got.data.limit); setCover(got.data.cover) } }} />
          <SignIn value={browser} onChange={setBrowser} />
          <UpdateLine tool={tool} />
        </>
      }
    >
      <div className="download">
        <LinkBar ref={field} label={site ? `${site} link` : 'Link'} placeholder={`Paste ${link}, such as ${example}`} value={url} wrong={url !== '' && !fits} onChange={(v) => setToolUrl(tool.id, v)} onEnter={() => void run()} />
        {url !== '' && !fits && <p className="aside">That is not {link}. {parsed ? 'This tool cannot use links from other sites.' : 'It should start with https://'}</p>}
        {fits && look.loading && <div className="found" aria-live="polite"><Dial progress={null} status="running" size={64} /><p>Looking up the {thing}</p></div>}
        {fits && !look.loading && look.error && <LookError error={look.error} />}
        {fits && clips?.length === 1 && <Found clip={clips[0]!} files={look.files} />}
        {fits && clips && clips.length > 1 && (
          <div className="clips">
            <p className="aside">This link has {clips.length} {thing}s.{clips.length >= 20 && ' Only the first 20 are shown. Playlists and extras can take a whole list.'}</p>
            {clips.map((c) => (
              <div key={c.index} className="clip">
                {c.picture !== null && <img src={look.files[c.picture]?.url} alt="" />}
                <Check checked={!left.includes(c.index)} onChange={(on) => setSkipped({ url, items: on ? left.filter((i) => i !== c.index) : [...left, c.index] })} note={c.duration ? formatTime(c.duration, 0) : undefined}>{shortenName(c.title, 70)}</Check>
              </div>
            ))}
          </div>
        )}
        {jobs.length > 0 ? <Queue jobs={jobs} /> : !url && (
          <div className="well"><span className="figure"><Icon path={tool.icon} size={58} /></span><h2 className="display">Paste a link to begin</h2><p>You will see what it is before anything is downloaded. Add as many as you like, and they wait in a queue.</p></div>
        )}
      </div>
    </ToolFrame>
  )
}

export function LinkBar({ ref, label, placeholder, value, wrong, onChange, onEnter }: { ref: Ref<HTMLInputElement>; label: string; placeholder: string; value: string; wrong: boolean; onChange: (v: string) => void; onEnter: () => void }) {
  return (
    <form className="link-bar" onSubmit={(e) => { e.preventDefault(); onEnter() }}>
      <input ref={ref} autoFocus className="input" type="url" aria-label={label} placeholder={placeholder} spellCheck={false} maxLength={4000} value={value} onChange={(e) => onChange(e.target.value.trim())} aria-invalid={wrong} />
      {value && <button type="button" className="icon-btn" aria-label="Clear the link" title="Clear" onClick={(e) => { onChange(''); e.currentTarget.form?.querySelector('input')?.focus() }}><Icon path={GLYPH.close} size={16} /></button>}
    </form>
  )
}

export function LookError({ error }: { error: JobError }) {
  return (
    <div className="found" role="alert">
      <div>
        <h2 className="display">{error.message}</h2>
        <p>{error.hint}</p>
        {error.detail && <details className="technical"><summary>Technical details</summary><pre className="selectable">{error.detail}</pre></details>}
      </div>
    </div>
  )
}

export function SignIn({ value, onChange }: { value: DownloadOptions['browser']; onChange: (v: DownloadOptions['browser']) => void }) {
  return (
    <Field label="Use my sign-in" hint="Off unless you need it. For videos only you can see, yt-dlp reads that browser's cookies once, on this PC, and sends them only to the site. Orrery does not store or log them.">
      {(id) => (
        <select id={id} className="input" value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as DownloadOptions['browser'])}>
          <option value="">Off</option>
          {BROWSERS.map((b) => <option key={b} value={b}>{NAMES[b]}{b === 'firefox' ? ' (most reliable)' : ''}</option>)}
        </select>
      )}
    </Field>
  )
}

function Found({ clip, files }: { clip: Clip; files: FileInfo[] }) {
  return (
    <div className="found">
      {clip.picture !== null && <img src={files[clip.picture]?.url} alt="" />}
      <div>
        <h2 className="display">{clip.title}</h2>
        <p>{clip.uploader}</p>
        <p className="mono">{clip.live ? 'Live now' : clip.duration ? formatTime(clip.duration, 0) : ''}</p>
      </div>
    </div>
  )
}

export function Queue({ jobs }: { jobs: JobView[] }) {
  return (
    <ul className="queue" aria-label="Downloads">
      {jobs.map((j) => (
        <li key={j.id}>
          <Dial progress={j.progress} status={j.status} size={44} />
          <div>
            <div className="truncate" title={j.title}>{j.title}</div>
            <div className="mono dim" aria-live="polite">
              {j.status === 'done' ? (j.outputs.length ? plural(j.outputs.length, 'file') + ', ' + formatBytes(j.outputs.reduce((n, o) => n + o.size, 0)) : j.note)
                : j.status === 'cancelled' ? 'Stopped. The finished part is kept for 7 days, so trying again carries on from there.' : j.status === 'failed' ? j.error?.message : j.note}
            </div>
            {j.warnings.length > 0 && <div className="warnings"><ul>{j.warnings.map((w, i) => <li key={i}><b>{shortenName(w.file, 60)}</b>: {w.message}</li>)}</ul></div>}
            {j.status === 'failed' && <p className="aside">{j.error?.hint}</p>}
            {j.status === 'failed' && j.error?.detail && <details className="technical"><summary>Technical details</summary><pre className="selectable">{j.error.detail}</pre></details>}
          </div>
          <div className="row">
            {isLive(j) ? <button className="btn small" onClick={() => void call('jobs:cancel', j.id)}>Cancel</button>
              : j.status === 'done' ? j.outputs.length > 0 && (
                <>
                  {j.outputs.length === 1 && <button className="btn" onClick={() => void call('files:open', j.outputs[0]!.path)}><Icon path={GLYPH.open} size={16} />Open</button>}
                  <OutputActions files={j.outputs} />
                </>
              ) : <button className="btn small" onClick={() => void call('jobs:retry', j.id)}><Icon path={GLYPH.retry} size={14} />Try again</button>}
          </div>
        </li>
      ))}
    </ul>
  )
}

export function UpdateLine({ tool }: { tool: ToolManifest }) {
  const [id, setId] = useState<string | null>(null)
  const job = useUi((s) => s.jobs.find((j) => j.id === id))
  const busy = job !== undefined && isLive(job)
  // Asking again after an update shows the version now in use.
  const version = useQuery<string>(tool.id, 'version', { after: job?.status === 'done' ? id : null })
  const said = useRef<string | null>(null)
  useEffect(() => {
    if (job?.status !== 'done' || said.current === job.id) return
    said.current = job.id
    const { version: now, changed } = job.data as { version: string; changed: boolean }
    useUi.getState().notify(changed ? `yt-dlp is now ${now}.` : `yt-dlp ${now} is already the newest.`)
  }, [job])
  return (
    <div className="setting-row">
      <div>yt-dlp <span className="mono">{version.data ?? ''}</span><small>{busy ? job.note : 'Sites change often. If downloads fail, update this first.'}</small></div>
      <button className="btn small" disabled={busy} onClick={() => void call('jobs:start', { toolId: tool.id, files: [], options: { update: true }, title: 'Update yt-dlp' }).then((started) => { if (started) setId(started) })}>Update</button>
    </div>
  )
}
