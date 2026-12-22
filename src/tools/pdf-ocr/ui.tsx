import { useState } from 'react'
import { plural } from '../../shared/format'
import type { Reading } from '../../shared/ocr'
import { Check, Segmented } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { PageFit, PageStep, PdfStage, pdfWhy } from '../../renderer/components/PdfPages'
import { ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { copyText, summary, WordBoxes } from '../../renderer/components/Words'
import { usePdf } from '../../renderer/lib/pdfs'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import type { OcrOptions } from './options'

export default function Ocr() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const pdf = usePdf(current)
  const [o, setO] = useState<OcrOptions>({ make: 'pdf', again: false })
  const [at, setAt] = useState<{ path?: string; page: number }>({ page: 1 })
  const page = at.path === current?.path ? at.page : 1
  const got = useQuery<{ own: boolean; reading: Reading }>(tool.id, 'page', current && pdf.doc && !job ? { path: current.path, page } : null, 200)
  const result = got.loading ? undefined : got.data
  const why = pdfWhy(current, pdf)
  return (
    <ToolFrame
      tool={tool}
      action={{ label: o.make === 'text' ? 'Take out the text' : files.length > 1 ? `Make ${files.length} PDFs searchable` : 'Make it searchable', disabled: busy || why !== undefined, why, run: () => void start(o) }}
      settings={
        <>
          <div className="field">
            <span className="label">Make</span>
            <Segmented label="Make" value={o.make} onChange={(make) => setO({ ...o, make })} options={[['pdf', 'PDF'], ['text', 'Text file'], ['both', 'Both']]} />
          </div>
          <Check checked={o.again} onChange={(again) => setO({ ...o, again })} note="Normally, pages that hold text already are left as they are.">Read every page again</Check>
          <div className="field">
            <div className="setting-row"><span className="label">On page {page}</span><button className="btn quiet small" disabled={!result?.reading.text} onClick={() => void copyText(result!.reading.text)}><Icon path={GLYPH.copy} size={14} />Copy</button></div>
            <div className="read-text selectable" tabIndex={0} aria-live="polite">{got.error ? got.error.message : result ? result.reading.text || 'No words were found here.' : 'Reading this page'}</div>
          </div>
          <p className="aside">Reads English, on this PC. The page looks the same afterwards: the words lie on it unseen, ready to search and copy.</p>
        </>
      }
    >
      <PdfStage tool={tool} title="Add a scanned PDF" job={job} files={files} current={current} pdf={pdf}>
        <div className="plate">
          <PageFit doc={pdf.doc} page={page}>{() => (result && !result.own ? <WordBoxes reading={result.reading} /> : null)}</PageFit>
          {pdf.doc && pdf.doc.numPages > 1 && <PageStep page={page} pages={pdf.doc.numPages} onPage={(p) => setAt({ path: current?.path, page: p })} />}
          <dl className="ledger" aria-live="polite">
            <div><dt>Pages</dt><dd className="mono">{pdf.doc && plural(pdf.doc.numPages, 'page')}</dd></div>
            <div><dt>This page</dt><dd className="mono">{got.error ? 'Could not be read' : result?.own ? 'Holds text already' : summary(result?.reading, got.loading)}</dd></div>
          </dl>
        </div>
      </PdfStage>
    </ToolFrame>
  )
}
