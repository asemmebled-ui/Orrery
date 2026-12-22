import { useEffect, useMemo, useRef, useState } from 'react'
import { plural } from '../../shared/format'
import { Check, Field } from '../../renderer/components/controls'
import { TextPane } from '../../renderer/components/Text'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { copyText, useDraft } from '../../renderer/lib/drafts'
import { explain, type Part } from './explain'
import type { Ask, Found } from './finder'
import tool from './manifest'

const FLAGS = [['g', 'Find all of them'], ['i', 'Ignore capitals'], ['m', '^ and $ for each line'], ['s', '. also takes line breaks'], ['u', 'Whole Unicode letters']] as const
const LIMIT = 1500
const SAMPLE = 'Ferry 12 leaves at 07:45 from pier 3.\nFerry 9 leaves at 18:20 from pier 11.\nThe harbour office opens at 9.'

/** Tries the pattern in a worker, and ends the worker when a pattern runs away. */
function useFound(ask: Ask | null): { found: Found | null; stuck: boolean } {
  const [got, setGot] = useState<{ key: string; found: Found | null; stuck: boolean }>({ key: '', found: null, stuck: false })
  const key = ask ? JSON.stringify(ask) : ''
  useEffect(() => {
    if (!key) return
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const end = (found: Found | null, stuck: boolean): void => { clearTimeout(limit); w.terminate(); setGot({ key, found, stuck }) }
    const limit = setTimeout(() => end(null, true), LIMIT)
    w.onmessage = (e: MessageEvent<{ ok?: Found }>) => end(e.data.ok ?? null, false)
    w.postMessage(JSON.parse(key))
    return () => { clearTimeout(limit); w.terminate() }
  }, [key])
  return key && got.key === key ? got : { found: key ? got.found : null, stuck: false }
}

export default function Regex() {
  const [source, setSource] = useDraft('regex:source', String.raw`(?<hour>\d{2}):(?<minute>\d{2})`)
  const [flags, setFlags] = useDraft('regex:flags', 'g')
  const [text, setText] = useDraft('regex:text', SAMPLE)
  const [swap, setSwap] = useDraft<string | null>('regex:swap', null)
  const problem = useMemo(() => { try { new RegExp(source, flags); return null } catch (e) { return e instanceof Error ? e.message.replace(/^Invalid regular expression: (\/.*\/\w*: )?/, '') : 'Not valid' } }, [source, flags])
  const parts = useMemo(() => { if (problem || !source) return []; try { return explain(source, flags) } catch { return [] } }, [source, flags, problem])
  const { found, stuck } = useFound(problem || !source ? null : { source, flags, text, replace: swap })
  const hits = found?.hits ?? NONE
  const back = useRef<HTMLDivElement>(null)
  const marked = useMemo(() => {
    const out: (string | { t: string; n: number })[] = []
    let at = 0
    hits.forEach((h, n) => { if (h.at < at || h.at + h.text.length > text.length) return; out.push(text.slice(at, h.at)); if (h.text) out.push({ t: h.text, n }); at = h.at + h.text.length })
    return [...out, text.slice(at)]
  }, [hits, text])
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: swap === null ? 'Copy the pattern' : 'Copy the new text', disabled: Boolean(problem) || !source, run: () => void (swap === null ? copyText(`/${source}/${flags}`, 'Pattern copied') : copyText(found?.replaced ?? '', 'Text copied')) }}
      settings={
        <>
          {FLAGS.map(([f, about]) => <Check key={f} checked={flags.includes(f)} onChange={(on) => setFlags(on ? flags + f : flags.replace(f, ''))}><span className="mono">{f}</span> {about}</Check>)}
          <Check checked={swap !== null} onChange={(on) => setSwap(on ? '$&' : null)}>Replace what is found</Check>
          {swap !== null && <Field label="Replace with" hint="$1 is the first group, $<name> a named one, and $& all of it.">{(id) => <input id={id} className="input mono" spellCheck={false} value={swap} onChange={(e) => setSwap(e.target.value)} />}</Field>}
          <div className="field"><span className="label">What it means</span><Meaning parts={parts} /></div>
        </>
      }
    >
      <div className="regex">
        <div className="pattern" data-bad={problem !== null}><span aria-hidden="true">/</span><input className="mono" aria-label="Pattern" autoFocus spellCheck={false} value={source} onChange={(e) => setSource(e.target.value)} /><span aria-hidden="true">/{flags}</span></div>
        <p className="verdict-line" role="status" data-tone={problem || stuck ? 'bad' : ''}>{problem ?? (stuck ? 'This pattern was stopped, because it tries so many ways that it could run for years. Look for a repeat inside a repeat, such as (a+)+.' : !source ? 'Write a pattern above.' : found ? `${plural(hits.length, 'match', 'matches')}${found.more ? ' and more' : ''}` : 'Looking')}</p>
        <div className="under-text mono">
          <div className="marks" ref={back} aria-hidden="true">{marked.map((m, i) => (typeof m === 'string' ? m : <mark key={i} data-odd={m.n % 2 === 1}>{m.t}</mark>))}{'\n'}</div>
          <textarea aria-label="Text to search" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} onScroll={(e) => { if (back.current) back.current.scrollTop = e.currentTarget.scrollTop }} />
        </div>
        {swap !== null ? <TextPane label="After replacing" value={found?.replaced ?? ''} copy /> : (
          <div className="hits">
            {hits.slice(0, 200).map((h, i) => <div key={i}><span className="mono dim">{h.at}</span><span className="mono truncate">{h.text || 'Nothing, between two characters'}</span><span className="mono dim truncate">{h.groups.map((g, n) => `${Object.keys(h.names).find((k) => h.names[k] === g && Object.keys(h.names).indexOf(k) === n) ?? n + 1}: ${g ?? 'not used'}`).join('   ')}</span></div>)}
            {hits.length > 200 && <p className="aside">and {hits.length - 200} more</p>}
          </div>
        )}
      </div>
    </ToolFrame>
  )
}
const NONE: Found['hits'] = []
const Meaning = ({ parts }: { parts: Part[] }) => <ul className="meaning">{parts.map((p, i) => <li key={i}>{p.raw && <code className="mono">{p.raw}</code>}<span>{p.says}</span>{p.inside && <Meaning parts={p.inside} />}</li>)}</ul>
