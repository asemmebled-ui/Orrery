import { useState } from 'react'
import { formatTime, parseTime } from '../../shared/time'
import { Field } from './controls'

/** A time to type, with a button that takes the moment on show. */
export function TimeBox({ label, value, min = 0, max, onChange, button, onHere }: { label: string; value: number; min?: number; max: number; onChange: (t: number) => void; button: string; onHere: () => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const typed = draft === null ? value : parseTime(draft)
  const wrong = typed === null || typed < min - 0.001 || typed > max + 0.001
  const commit = (): void => {
    if (draft !== null && !wrong) onChange(typed)
    setDraft(null)
  }
  return (
    <Field label={label}>
      {(id) => (
        <div className="time-box">
          <input id={id} className="input mono" spellCheck={false} value={draft ?? formatTime(value, 2)} aria-invalid={wrong} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit() }} />
          <button className="btn small" onClick={onHere}>{button}</button>
        </div>
      )}
    </Field>
  )
}
