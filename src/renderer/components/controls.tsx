import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { tick } from '../lib/sound'

export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <small className="dim">{hint}</small>}
    </div>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const name = useId()
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <label key={id}>
          <input type="radio" name={name} checked={id === value} onChange={() => { tick(); onChange(id) }} />
          {text}
        </label>
      ))}
    </div>
  )
}

export function Colour({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      {(id) => <span className="colour"><input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} /><span className="mono">{value.toUpperCase()}</span></span>}
    </Field>
  )
}

interface NumberProps { label: string; value: number | null; onChange: (v: number | null) => void; unit?: string; min?: number; max?: number; placeholder?: string }

export function NumberField({ label, value, onChange, unit, min = 1, max = 16383, placeholder }: NumberProps) {
  // Keep what was typed while it is not a valid number, so the field never fights the person using it.
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? (value === null ? '' : String(value))
  const invalid = text !== '' && !(Number(text) >= min && Number(text) <= max && Number.isInteger(Number(text)))
  return (
    <Field label={label}>
      {(id) => (
        <div className="input-unit">
          <input
            id={id} className="input mono" inputMode="numeric" value={text} placeholder={placeholder} aria-invalid={invalid}
            onChange={(e) => {
              const next = e.target.value.replace(/[^\d]/g, '').slice(0, 6)
              setDraft(next)
              const n = Number(next)
              onChange(next === '' ? null : Math.min(max, Math.max(min, n)))
            }}
            onBlur={() => setDraft(null)}
          />
          {unit && <span>{unit}</span>}
        </div>
      )}
    </Field>
  )
}

export function Check({ checked, onChange, children, note }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; note?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => { tick(); onChange(e.target.checked) }} />
      <span>{children}{note && <small>{note}</small>}</span>
    </label>
  )
}

interface SliderProps { label: string; value: number; min: number; max: number; step?: number; unit?: string; decimals?: number; /** The number to print, when the line itself is not even. */ shown?: number; onChange: (v: number) => void; onReset?: () => void }

export function Slider({ label, value, min, max, step = 1, unit = '', decimals = 0, shown = value, onChange, onReset }: SliderProps) {
  const id = useId()
  return (
    <div className="field">
      <div className="setting-row">
        <label className="label" htmlFor={id}>{label}</label>
        <span className="mono">{shown.toFixed(decimals)}{unit}</span>
      </div>
      <input id={id} type="range" className="slider" min={min} max={max} step={step} value={value} style={{ '--at': (value - min) / (max - min) } as CSSProperties} onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={onReset} />
    </div>
  )
}
