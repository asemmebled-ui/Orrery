import { clipboard } from 'electron'

const raw = (format: string): string => `electron application/osclipboard;format="${format}"`
/** The marks Microsoft documents for things that must not be remembered. Password managers put them on what they copy. */
const KEEP_OUT = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore']
const MAY_KEEP = 'CanIncludeInClipboardHistory'

/** What is on the clipboard, unless its owner asked for it not to be kept. The marks are read before the text is. */
export async function readClipboard(): Promise<{ text: string } | 'private' | null> {
  for (const f of KEEP_OUT) if (await clipboard.has(raw(f))) return 'private'
  if (await clipboard.has(raw(MAY_KEEP))) {
    // Here the value decides: 0 means no. Anything that cannot be read counts as no.
    try {
      const item = (await clipboard.read()).find((i) => i.types.includes(raw(MAY_KEEP)))
      const value = new Uint8Array(await (await item!.getType(raw(MAY_KEEP)) as Blob).arrayBuffer())
      if (!value.some((b) => b !== 0)) return 'private'
    } catch { return 'private' }
  }
  const text = await clipboard.readText()
  // Something else may have been copied between the two looks. Its marks count too.
  for (const f of KEEP_OUT) if (await clipboard.has(raw(f))) return 'private'
  return text ? { text } : null
}
