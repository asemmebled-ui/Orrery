import DOMPurify from 'dompurify'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef } from 'react'
import type { FileInfo } from '../../shared/ipc'
import { parseWebUrl } from '../../shared/manifest'
import { Segmented } from '../../renderer/components/controls'
import { TextPane } from '../../renderer/components/Text'
import { JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useDraft, useTextFiles } from '../../renderer/lib/drafts'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { page, titleOf, toHtml } from './render'

const SAMPLE = `# Tides\n\nThe moon pulls the sea into **two bulges**, so most harbours see two high tides a day.\n\nThe pull falls off with the cube of distance:\n\n$$\nF \\approx \\frac{2 G M m r}{d^3}\n$$\n\nThat is why the Sun, though it is $2.7 \\times 10^7$ times heavier than the Moon, matters less.\n\n| Tide | When |\n|---|---|\n| Spring | New and full moon |\n| Neap | Half moon |\n\n- [x] Measure the harbour wall\n- [ ] Ask about the ferry\n`
/** Written text can hold web code, on purpose or not. Only plain formatting gets through. */
export const clean = (html: string): string => DOMPurify.sanitize(html, { USE_PROFILES: { html: true, mathMl: true }, FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'video', 'audio', 'source'], FORBID_ATTR: ['style', 'class', 'id', 'srcset'], ADD_ATTR: ['checked', 'disabled'] })

export default function Markdown() {
  const { job, start } = useTool(tool)
  const [text, setText] = useDraft('markdown:text', '')
  const [name, setName] = useDraft('markdown:name', '')
  const [as, setAs] = useDraft<'md' | 'html' | 'pdf'>('markdown:as', 'pdf')
  const [view, setView] = useDraft<'both' | 'write' | 'read'>('markdown:view', 'both')
  const take = useCallback((t: string, f: FileInfo) => { setText(t); setName(f.name.replace(/\.[^.]+$/, '')) }, [setText, setName])
  useTextFiles(tool, take)
  const late = useDeferredValue(text)
  const html = useMemo(() => clean(toHtml(late)), [late])
  const paper = useRef<HTMLDivElement>(null)
  useEffect(() => { if (paper.current) paper.current.innerHTML = html }, [html, view, job])
  const title = name || titleOf(text)
  const save = async (): Promise<void> => {
    if (as === 'pdf') { const made = await call('page:pdf', { html: page(title, html) }); if (made) await start({ name: title, ext: 'pdf', text: '' }, [made]); return }
    await start({ name: title, ext: as, text: as === 'md' ? text : page(title, html) }, [])
  }
  return (
    <ToolFrame
      tool={tool}
      action={{ label: `Save as ${{ pdf: 'PDF', html: 'a web page', md: 'Markdown' }[as]}`, disabled: !text.trim() || job?.status === 'running', why: text.trim() ? undefined : 'Write something first.', run: () => void save() }}
      settings={
        <>
          <div className="field"><span className="label">Show</span><Segmented label="Show" value={view} onChange={setView} options={[['both', 'Both'], ['write', 'Writing'], ['read', 'Page']]} /></div>
          <div className="field"><span className="label">Save as</span><Segmented label="Save as" value={as} onChange={setAs} options={[['pdf', 'PDF'], ['html', 'Web page'], ['md', 'Markdown']]} /></div>
          <div className="cheats mono" aria-label="How to write"><span># Heading</span><span>**bold** and *italic*</span><span>- a list</span><span>[link](https://…)</span><span>`code`</span><span>$x^2$ for maths</span><span>$$ … $$ on its own line</span></div>
          <div className="chips"><button className="btn small" onClick={() => void pickInto(tool)}>Open a file</button>{!text && <button className="btn small" onClick={() => setText(SAMPLE)}>Try an example</button>}</div>
          <p className="aside">Your text stays here while Orrery is open. Save it as Markdown to keep it. Pictures from the internet are not loaded.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} again="Back to writing" /> : (
        <div className="panes">
          {view !== 'read' && <TextPane label={name || 'Writing'} value={text} onChange={setText} placeholder="Write here" autoFocus />}
          {view !== 'write' && (
            <div className="text-pane"><header><span className="label">Page</span></header>
              <div className="page-paper selectable" ref={paper} onClick={(e) => { const a = (e.target as Element).closest('a'); if (!a) return; e.preventDefault(); const u = parseWebUrl(a.getAttribute('href') ?? ''); if (u) void call('link:open', u.href) }} />
            </div>
          )}
        </div>
      )}
    </ToolFrame>
  )
}
