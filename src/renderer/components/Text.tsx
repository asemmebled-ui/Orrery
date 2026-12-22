import { useId, type ReactNode, type Ref } from 'react'
import { copyText } from '../lib/drafts'
import { GLYPH, Icon } from './Icon'

interface Props { label: string; value: string; onChange?: (v: string) => void; placeholder?: string; copy?: boolean; bad?: boolean; mono?: boolean; extra?: ReactNode; ref?: Ref<HTMLTextAreaElement>; autoFocus?: boolean }
/** A large place to write, or to read a result from. */
export function TextPane({ label, value, onChange, placeholder, copy = false, bad = false, mono = true, extra, ref, autoFocus }: Props) {
  const id = useId()
  return (
    <div className="text-pane" data-bad={bad}>
      <header><label className="label" htmlFor={id}>{label}</label>{extra}{copy && <button className="btn quiet small" disabled={!value} onClick={() => void copyText(value)}><Icon path={GLYPH.copy} size={14} />Copy</button>}{onChange && value && <button className="btn quiet small" onClick={() => onChange('')}>Clear</button>}</header>
      <textarea id={id} ref={ref} className={mono ? 'mono' : undefined} autoFocus={autoFocus} spellCheck={false} readOnly={!onChange} value={value} placeholder={placeholder} aria-invalid={bad} onChange={(e) => onChange?.(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Tab' && !e.shiftKey && onChange && !e.ctrlKey && !e.altKey && e.currentTarget.selectionStart !== e.currentTarget.selectionEnd) { e.preventDefault(); document.execCommand('insertText', false, '  ') } }} />
    </div>
  )
}
