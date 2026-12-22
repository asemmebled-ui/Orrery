import { SHORTCUTS, type ShortcutId } from '../../shared/state'

/** Turns a key press into text such as "Ctrl+Shift+K". Null while only modifiers are held. */
export function chordOf(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'Dead', 'Process'].includes(e.key)) return null
  const isLetter = /^\p{L}$/u.test(e.key)
  const printable = [...e.key].length === 1
  const key = e.key === ' ' ? 'Space' : isLetter ? e.key.toUpperCase() : e.key
  // Shift is already part of a symbol such as "?".
  const shift = e.shiftKey && (isLetter || !printable)
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', shift && 'Shift', e.metaKey && 'Super', key].filter(Boolean).join('+')
}

export const keysFor = (id: ShortcutId, custom: Partial<Record<ShortcutId, string>>): string => custom[id] ?? SHORTCUTS[id].keys

export function shortcutFor(chord: string, custom: Partial<Record<ShortcutId, string>>): ShortcutId | null {
  return (Object.keys(SHORTCUTS) as ShortcutId[]).find((id) => keysFor(id, custom) === chord) ?? null
}

export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLInputElement) return !['checkbox', 'radio', 'range', 'button'].includes(target.type)
  return target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
}
