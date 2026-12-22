import 'pdfjs-dist/web/pdf_viewer.css'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { shortenName } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import { Segmented } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EmptyWell, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { drawPage, inTurn } from '../../renderer/lib/pdf'
import { call, useUi } from '../../renderer/lib/store'
import { Book, type BookState, type OutlineItem } from './book'
import tool from './manifest'

type Side = 'pages' | 'outline' | 'find'
const NIGHT = 'orrery.pdf.night'
const BLANK = new Book({ path: '', name: '', ext: 'pdf', size: 0, kind: 'pdf', url: '' })
const useBook = (book: Book): BookState => useSyncExternalStore(book.subscribe, book.snapshot)

export default function PdfViewer() {
  const { files } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const [books, setBooks] = useState<Record<string, Book>>({})
  const [side, setSide] = useState<Side>('pages')
  const [night, setNight] = useState(() => localStorage.getItem(NIGHT) === '1')
  const field = useRef<HTMLInputElement>(null)
  const book = (current && books[current.path]) ?? BLANK
  const s = useBook(book)
  const register = useCallback((b: Book) => setBooks((all) => ({ ...all, [b.file.path]: b })), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!e.ctrlKey || e.altKey) return
      const act = { f: () => { setSide('find'); requestAnimationFrame(() => field.current?.select()) }, '=': () => book.zoom('in'), '+': () => book.zoom('in'), '-': () => book.zoom('out'), '0': () => book.zoom('page-width') }[e.key.toLowerCase()]
      if (!act) return
      e.preventDefault()
      act()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [book])

  const flipNight = (): void => {
    localStorage.setItem(NIGHT, night ? '0' : '1')
    setNight(!night)
  }

  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: 'Open a PDF', run: () => void pickInto(tool) }}
      settings={current && (
        <>
          <Segmented label="Side panel" value={side} onChange={setSide} options={[['pages', 'Pages'], ['outline', 'Outline'], ['find', 'Find']]} />
          {side === 'pages' && s.status === 'ready' && <Thumbs key={current.path} book={book} page={s.page} />}
          {side === 'outline' && (s.outline.length ? <Outline items={s.outline} onGo={(d) => book.follow(d)} /> : <p className="aside">This PDF has no outline.</p>)}
          {side === 'find' && (
            <form className="field" onSubmit={(e) => { e.preventDefault(); book.find(s.find.query, 'next') }}>
              <label className="label" htmlFor="pdf-find">Find in this PDF</label>
              <input id="pdf-find" ref={field} autoFocus className="input" spellCheck={false} value={s.find.query} onChange={(e) => book.find(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); book.find(s.find.query, 'back') } }} />
              <div className="setting-row">
                <span className="mono dim" role="status">{!s.find.query ? '' : s.find.total ? `${s.find.current} of ${s.find.total}` : s.find.busy ? 'Searching' : 'Not found'}</span>
                <span className="row">
                  <button type="button" className="icon-btn" aria-label="Previous match" title="Previous match (Shift+Enter)" disabled={!s.find.total} onClick={() => book.find(s.find.query, 'back')}><Icon path="M6 15l6-6 6 6" size={16} /></button>
                  <button className="icon-btn" aria-label="Next match" title="Next match (Enter)" disabled={!s.find.total}><Icon path="M6 9l6 6 6-6" size={16} /></button>
                </span>
              </div>
            </form>
          )}
        </>
      )}
    >
      {!current ? <EmptyWell tool={tool} title="Open a PDF to read" /> : (
        <>
          <div className="tabs" role="tablist" aria-label="Open PDFs">
            {files.map((f) => (
              <div key={f.path} className="tab" data-here={f === current}>
                <button role="tab" aria-selected={f === current} title={f.path} onClick={() => useUi.getState().pick(tool.id, f.path)}>{shortenName(f.name, 26)}</button>
                <button className="icon-btn" aria-label={`Close ${f.name}`} title="Close" onClick={() => useUi.getState().removeToolFile(tool.id, f.path)}><Icon path={GLYPH.close} size={12} /></button>
              </div>
            ))}
          </div>
          <div className="reader-bar" role="toolbar" aria-label="Page and zoom">
            <button className="icon-btn" aria-label="Previous page" title="Previous page" disabled={s.page <= 1} onClick={() => book.go(s.page - 1)}><Icon path="M6 15l6-6 6 6" size={16} /></button>
            <button className="icon-btn" aria-label="Next page" title="Next page" disabled={s.page >= s.pages} onClick={() => book.go(s.page + 1)}><Icon path="M6 9l6 6 6-6" size={16} /></button>
            <PageBox key={s.page} page={s.page} pages={s.pages} onGo={(p) => book.go(p)} />
            <span className="gap" />
            <button className="icon-btn" aria-label="Zoom out" title="Zoom out (Ctrl+-)" onClick={() => book.zoom('out')}><Icon path="M5 12h14" size={16} /></button>
            <span className="mono zoom">{Math.round(s.scale * 100)}%</span>
            <button className="icon-btn" aria-label="Zoom in" title="Zoom in (Ctrl+=)" onClick={() => book.zoom('in')}><Icon path={GLYPH.add} size={16} /></button>
            <button className="btn quiet small" title="Ctrl+0" onClick={() => book.zoom('page-width')}>Fit width</button>
            <button className="btn quiet small" onClick={() => book.zoom('page-fit')}>Whole page</button>
            <span className="gap" />
            <button className="btn quiet small" aria-pressed={night} onClick={flipNight}><Icon path="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z" size={16} />Dark pages</button>
          </div>
          <div className="reader" data-night={night}>
            {files.map((f) => <Reader key={f.path} file={f} book={books[f.path] ?? BLANK} active={f === current} onBook={register} />)}
          </div>
        </>
      )}
    </ToolFrame>
  )
}

function PageBox({ page, pages, onGo }: { page: number; pages: number; onGo: (p: number) => void }) {
  const [text, setText] = useState(String(page))
  return (
    <form className="page-box mono" onSubmit={(e) => { e.preventDefault(); onGo(Math.min(pages, Math.max(1, Number(text) || page))) }}>
      <input className="input mono" aria-label="Page" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 6))} onBlur={() => setText(String(page))} />
      <span>of {pages}</span>
    </form>
  )
}

function Reader({ file, book, active, onBook }: { file: FileInfo; book: Book; active: boolean; onBook: (b: Book) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const s = useBook(book)
  // A tab loads the first time it is looked at.
  const [wanted, setWanted] = useState(active)
  if (active && !wanted) setWanted(true)
  useEffect(() => {
    if (!wanted) return
    const b = new Book(file)
    onBook(b)
    void b.open(box.current!)
    return () => b.close()
  }, [file, wanted, onBook])
  useEffect(() => { if (active && s.status === 'ready') box.current?.focus({ preventScroll: true }) }, [active, s.status])

  const onClick = (e: MouseEvent): void => {
    const href = e.target instanceof Element ? e.target.closest('a')?.href : undefined
    if (!href || !/^https?:/.test(href) || new URL(href).origin === location.origin) return
    e.preventDefault()
    void call('link:open', href)
  }
  return (
    <div className="reader-tab" data-active={active}>
      <div className="pages selectable" ref={box} tabIndex={active ? 0 : -1} aria-label={`Pages of ${file.name}`} onClickCapture={onClick}><div className="pdfViewer" /></div>
      {s.status === 'loading' && <div className="outcome cover"><p>Opening</p></div>}
      {s.status === 'locked' && <Ask wrong={s.wrong} onAnswer={(p) => book.unlock(p)} />}
      {s.status === 'failed' && (
        <div className="outcome cover">
          <h2 className="display">This PDF could not be opened</h2>
          <p>It may be damaged, or not really a PDF. If it came from a download, try downloading it again.</p>
          <details className="technical"><summary>Technical details</summary><pre className="selectable">{s.problem}</pre></details>
        </div>
      )}
    </div>
  )
}

function Ask({ wrong, onAnswer }: { wrong: boolean; onAnswer: (p: string) => void }) {
  const [password, setPassword] = useState('')
  return (
    <form className="outcome cover" onSubmit={(e) => { e.preventDefault(); if (password) onAnswer(password) }}>
      <h2 className="display">This PDF is locked</h2>
      <p>{wrong ? 'That password did not work. Check capital letters and spaces.' : 'Type its password to read it. The password is not saved.'}</p>
      <div className="row">
        <input className="input" type="password" autoFocus autoComplete="off" aria-label="Password" aria-invalid={wrong} value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="btn">Open</button>
      </div>
    </form>
  )
}

function Outline({ items, onGo }: { items: OutlineItem[]; onGo: (dest: unknown) => void }) {
  return (
    <ul className="outline">
      {items.map((it, i) => (
        <li key={i}>
          <button onClick={() => onGo(it.dest)}>{it.title}</button>
          {it.items.length > 0 && <Outline items={it.items} onGo={onGo} />}
        </li>
      ))}
    </ul>
  )
}

function Thumbs({ book, page }: { book: Book; page: number }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }) }, [page])
  return (
    <div className="thumbs" ref={list}>
      {Array.from({ length: book.state.pages }, (_, i) => <Thumb key={i} book={book} number={i + 1} here={page === i + 1} />)}
    </div>
  )
}

function Thumb({ book, number, here }: { book: Book; number: number; here: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return
      watch.disconnect()
      void inTurn(async () => {
        const page = await book.doc?.getPage(number)
        if (page && el.isConnected) await drawPage(page, el, 112)
      }).catch(() => { /* the tab was closed */ })
    }, { rootMargin: '200px' })
    watch.observe(el)
    return () => watch.disconnect()
  }, [book, number])
  return (
    <button className="page-thumb" aria-label={`Page ${number}`} aria-current={here ? 'page' : undefined} onClick={() => book.go(number)}>
      <canvas ref={canvas} width={112} height={158} />
      <span className="mono">{number}</span>
    </button>
  )
}
