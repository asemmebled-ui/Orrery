import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { Check, Segmented } from '../../renderer/components/controls'
import { PageStep, PdfPreview, PdfStage, pdfWhy } from '../../renderer/components/PdfPages'
import { Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePdf } from '../../renderer/lib/pdfs'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { compressPdfOptions, LEVELS, type Level } from './options'

/** Larger files are not tried in advance, because it would take too long. */
const TRY_UNDER = 80_000_000

export default function Compress() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const pdf = usePdf(current)
  const [level, setLevel] = useState<Level>('balanced')
  const [before, setBefore] = useState(false)
  const [at, setAt] = useState<{ path?: string; page: number }>({ page: 1 })
  const page = at.path === current?.path ? at.page : 1
  const big = Boolean(current && current.size > TRY_UNDER)
  const sample = useQuery<{ size: number; pages: number; pictures: number }>(tool.id, 'sample', current && pdf.doc && !job && !big ? { path: current.path, level } : null, 150)
  const result = sample.loading ? undefined : sample.data
  const saved = result && current ? Math.round((1 - result.size / current.size) * 100) : 0
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Compress ${plural(files.length, 'PDF')}` : 'Compress', disabled: busy || !files.length || (files.length === 1 && Boolean(pdf.problem)), why: pdfWhy(current, pdf), run: () => void start({ level }) }}
      settings={
        <>
          <div className="field">
            <span className="label">Quality</span>
            <Segmented label="Quality" value={level} onChange={setLevel} options={(['exact', 'balanced', 'small'] as const).map((l) => [l, LEVELS[l].name] as const)} />
            <small className="dim">{LEVELS[level].about}</small>
          </div>
          <Check checked={before} onChange={setBefore}>Show the original</Check>
          <Presets toolId={tool.id} options={{ level }} onLoad={(saved) => { const got = compressPdfOptions.safeParse(saved); if (got.success) setLevel(got.data.level) }} />
          <p className="aside">Text and drawings stay sharp at every level. Most of the saving comes from photos and scans.</p>
        </>
      }
    >
      <PdfStage tool={tool} title="Add PDFs to compress" job={job} files={files} current={current} pdf={pdf}>
        {sample.error ? <div className="outcome"><h2 className="display">{sample.error.message}</h2><p>{sample.error.hint}</p></div> : (
          <div className="plate">
            <PdfPreview file={before || big ? current : (sample.files[0] ?? current)} page={page} />
            {pdf.doc && pdf.doc.numPages > 1 && <PageStep page={page} pages={pdf.doc.numPages} onPage={(p) => setAt({ path: current?.path, page: p })} />}
            <dl className="ledger" aria-live="polite">
              <div><dt>Now</dt><dd className="mono">{current && formatBytes(current.size)}</dd></div>
              <div><dt>After</dt><dd className="mono">{big ? 'Known when it is done' : result ? formatBytes(result.size) : 'Working it out'}</dd></div>
              <div><dt>Saving</dt><dd className="mono">{!result ? '' : saved > 0 ? `${saved}% smaller` : 'Nothing to gain'}</dd></div>
              <div><dt>Pictures reduced</dt><dd className="mono">{result ? (level === 'exact' ? 'None' : result.pictures) : ''}</dd></div>
            </dl>
          </div>
        )}
      </PdfStage>
    </ToolFrame>
  )
}
