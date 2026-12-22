import { useEffect, useState } from 'react'
import { plural } from '../../shared/format'
import { expand, parsePages } from '../../shared/pages'
import { Field, NumberField, Segmented, Slider } from '../../renderer/components/controls'
import { PageFit, PageStep, PdfStage, pdfWhy } from '../../renderer/components/PdfPages'
import { Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePdf } from '../../renderer/lib/pdfs'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { toImagesOptions, type ToImagesOptions } from './options'

export default function ToImages() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const pdf = usePdf(current)
  const [o, setO] = useState<ToImagesOptions>({ format: 'png', dpi: 150, quality: 90, pages: '' })
  const [at, setAt] = useState<{ path?: string; page: number }>({ page: 1 })
  const count = pdf.doc?.numPages ?? 0
  const page = at.path === current?.path ? at.page : 1
  const list = count && o.pages.trim() ? parsePages(o.pages, count) : null
  const many = list?.ranges ? new Set(expand(list.ranges)).size : count
  const [inches, setInches] = useState<[number, number] | null>(null)
  useEffect(() => {
    let gone = false
    void pdf.doc?.getPage(page).then((p) => { const v = p.getViewport({ scale: 1 / p.userUnit }); if (!gone) setInches([v.width / 72, v.height / 72]) }).catch(() => {})
    return () => { gone = true }
  }, [pdf.doc, page])
  // Page choices only make sense against one PDF at a time.
  const why = pdfWhy(current, pdf) ?? (files.length === 1 ? (list?.problem ?? undefined) : undefined)
  const set = (patch: Partial<ToImagesOptions>): void => setO((x) => ({ ...x, ...patch }))
  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length > 1 ? `Convert ${files.length} PDFs` : many ? `Make ${plural(many, 'picture')}` : 'Convert', disabled: busy || why !== undefined, why,
        run: () => void start({ ...o, pages: files.length > 1 ? '' : o.pages })
      }}
      settings={
        <>
          <Segmented label="Format" value={o.format} onChange={(format) => set({ format })} options={[['png', 'PNG'], ['jpg', 'JPG']]} />
          {o.format === 'jpg' && <Slider label="Quality" min={40} max={100} value={o.quality} onChange={(quality) => set({ quality })} onReset={() => set({ quality: 90 })} />}
          <div className="field">
            <span className="label">Sharpness</span>
            <Segmented label="Sharpness" value={String(o.dpi)} onChange={(v) => set({ dpi: Number(v) })} options={[['96', 'Screen'], ['150', 'Reading'], ['300', 'Print'], ['600', 'Fine']]} />
          </div>
          <NumberField label="Dots per inch (DPI)" value={o.dpi} min={36} max={1200} onChange={(dpi) => { if (dpi) set({ dpi }) }} />
          {files.length < 2 && (
            <Field label="Pages" hint={list?.problem ?? 'Leave this empty for every page. For example 1-3, 5'}>
              {(id) => <input id={id} className="input mono" spellCheck={false} autoComplete="off" placeholder="All" aria-invalid={Boolean(list?.problem)} value={o.pages} onChange={(e) => set({ pages: e.target.value })} />}
            </Field>
          )}
          <Presets toolId={tool.id} options={{ ...o, pages: '' }} onLoad={(saved) => { const got = toImagesOptions.safeParse(saved); if (got.success) setO({ ...got.data, pages: o.pages }) }} />
        </>
      }
    >
      <PdfStage tool={tool} title="Add a PDF to turn into pictures" job={job} files={files} current={current} pdf={pdf}>
        <div className="plate">
          <PageFit doc={pdf.doc} page={page} />
          {count > 1 && <PageStep page={page} pages={count} onPage={(p) => setAt({ path: current?.path, page: p })} />}
          <dl className="ledger">
            <div><dt>This page</dt><dd className="mono">{inches && `${Math.round(inches[0] * 25.4)} × ${Math.round(inches[1] * 25.4)} mm`}</dd></div>
            <div><dt>As a picture</dt><dd className="mono">{inches && `${Math.floor(inches[0] * o.dpi + 1e-6)} × ${Math.floor(inches[1] * o.dpi + 1e-6)}`}</dd></div>
            <div><dt>Format</dt><dd className="mono">{o.format.toUpperCase()}</dd></div>
            <div><dt>Pictures</dt><dd className="mono">{many || ''}</dd></div>
          </dl>
        </div>
      </PdfStage>
    </ToolFrame>
  )
}
