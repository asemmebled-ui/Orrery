import { plural } from '../../shared/format'
import type { Reading } from '../../shared/ocr'
import { useUi } from '../lib/store'

/** Boxes over the words that were read. Doubtful ones are drawn in the warning colour. */
export function WordBoxes({ reading: r }: { reading: Reading }) {
  return (
    <svg className="word-boxes" viewBox={`0 0 ${r.width} ${r.height}`} aria-hidden="true">
      {r.lines.flatMap((l) => l.words).map((w, i) => (
        <rect key={i} data-doubt={w.sure < 70} width={w.w} height={w.h} transform={`translate(${w.x} ${w.y}) rotate(${(w.angle * 180) / Math.PI})`}><title>{w.text}</title></rect>
      ))}
    </svg>
  )
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    useUi.getState().notify('Text copied.')
  } catch {
    useUi.getState().notify('The text could not be copied. Click the window and try again.', 'error')
  }
}

export function summary(r: Reading | undefined, loading: boolean): string {
  if (loading || !r) return 'Reading'
  const words = r.text.split(/\s+/).filter(Boolean).length
  return words ? `${plural(words, 'word')}, ${Math.round(r.sure)}% sure` : 'No words found'
}
