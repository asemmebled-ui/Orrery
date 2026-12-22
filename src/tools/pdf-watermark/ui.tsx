import { useState } from 'react'
import { plural } from '../../shared/format'
import { Check, Colour, Field, NumberField, Segmented, Slider } from '../../renderer/components/controls'
import { PageStep, PdfPreview, PdfStage, pdfWhy } from '../../renderer/components/PdfPages'
import { Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePdf } from '../../renderer/lib/pdfs'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { NO_STAMP, numberText, PLACES, stampOptions, type StampOptions } from './options'

const PLACE_NAMES: Record<(typeof PLACES)[number], string> = { 'top-left': 'Top left', top: 'Top middle', 'top-right': 'Top right', 'bottom-left': 'Bottom left', bottom: 'Bottom middle', 'bottom-right': 'Bottom right' }

export default function Stamp() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const pdf = usePdf(current)
  const [o, setO] = useState<StampOptions>({ ...NO_STAMP, mark: { ...NO_STAMP.mark, text: 'DRAFT' } })
  const [tab, setTab] = useState<'mark' | 'numbers'>('mark')
  const [at, setAt] = useState<{ path?: string; page: number }>({ page: 1 })
  const page = at.path === current?.path ? at.page : 1
  const mark = (patch: Partial<StampOptions['mark']>): void => setO((x) => ({ ...x, mark: { ...x.mark, ...patch } }))
  const numbers = (patch: Partial<StampOptions['numbers']>): void => setO((x) => ({ ...x, numbers: { ...x.numbers, ...patch } }))
  const nothing = !o.mark.text.trim() && !o.numbers.on
  const sample = useQuery(tool.id, 'page', current && pdf.doc && !job && !nothing ? { path: current.path, page, ...o } : null, 120)
  const why = pdfWhy(current, pdf) ?? (nothing ? 'Write a watermark, or switch on page numbers.' : (sample.error?.message ?? undefined))
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Stamp ${plural(files.length, 'PDF')}` : 'Stamp', disabled: busy || why !== undefined, why, run: () => void start(o) }}
      settings={
        <>
          <Segmented label="What to add" value={tab} onChange={setTab} options={[['mark', 'Watermark'], ['numbers', 'Page numbers']]} />
          {tab === 'mark' ? (
            <>
              <Field label="Words" hint="Leave this empty for no watermark.">{(id) => <input id={id} className="input" maxLength={200} value={o.mark.text} onChange={(e) => mark({ text: e.target.value })} />}</Field>
              <Slider label="Size" unit="%" min={5} max={100} value={Math.round(o.mark.size * 100)} onChange={(v) => mark({ size: v / 100 })} onReset={() => mark({ size: 0.7 })} />
              <Slider label="Strength" unit="%" min={3} max={100} value={Math.round(o.mark.opacity * 100)} onChange={(v) => mark({ opacity: v / 100 })} onReset={() => mark({ opacity: 0.22 })} />
              <Slider label="Slant" unit="°" min={-90} max={90} value={o.mark.angle} onChange={(angle) => mark({ angle })} onReset={() => mark({ angle: 45 })} />
              <Colour label="Colour" value={o.mark.colour} onChange={(colour) => mark({ colour })} />
              <Check checked={o.mark.repeat} onChange={(repeat) => mark({ repeat })}>Repeat across the page</Check>
            </>
          ) : (
            <>
              <Check checked={o.numbers.on} onChange={(on) => numbers({ on })}>Add page numbers</Check>
              {o.numbers.on && (
                <>
                  <Field label="Where">{(id) => <select id={id} className="input" value={o.numbers.place} onChange={(e) => numbers({ place: e.target.value as StampOptions['numbers']['place'] })}>{PLACES.map((p) => <option key={p} value={p}>{PLACE_NAMES[p]}</option>)}</select>}</Field>
                  <Field label="Style">{(id) => <select id={id} className="input" value={o.numbers.style} onChange={(e) => numbers({ style: e.target.value as StampOptions['numbers']['style'] })}>{(['n', 'n-of', 'page-n', 'dash'] as const).map((s) => <option key={s} value={s}>{numberText(s, 3, 12)}</option>)}</select>}</Field>
                  <NumberField label="First number" value={o.numbers.start} min={0} max={100000} onChange={(v) => numbers({ start: v ?? 1 })} />
                  <NumberField label="Pages to leave out at the front" value={o.numbers.skip} min={0} max={1000} onChange={(v) => numbers({ skip: v ?? 0 })} />
                  <Slider label="Size" unit=" pt" min={6} max={32} value={o.numbers.size} onChange={(size) => numbers({ size })} onReset={() => numbers({ size: 10 })} />
                  <Colour label="Colour" value={o.numbers.colour} onChange={(colour) => numbers({ colour })} />
                </>
              )}
            </>
          )}
          <Presets toolId={tool.id} options={o} onLoad={(v) => { const got = stampOptions.safeParse(v); if (got.success) setO(got.data) }} />
        </>
      }
    >
      <PdfStage tool={tool} title="Add PDFs to stamp" job={job} files={files} current={current} pdf={pdf}>
        <div className="plate">
          {sample.error ? <div className="outcome"><h2 className="display">{sample.error.message}</h2><p>{sample.error.hint}</p></div>
            : nothing ? <PdfPreview file={current} page={page} /> : sample.files[0] ? <PdfPreview file={sample.files[0]} /> : <div className="page-fit" />}
          {pdf.doc && <PageStep page={page} pages={pdf.doc.numPages} onPage={(p) => setAt({ path: current?.path, page: p })} />}
        </div>
      </PdfStage>
    </ToolFrame>
  )
}
