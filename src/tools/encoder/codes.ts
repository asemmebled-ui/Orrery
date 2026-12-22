export const CODES = [['base64', 'Base64'], ['base64url', 'Base64 for links'], ['url', 'Web address'], ['html', 'HTML'], ['hex', 'Hex']] as const
export type Code = (typeof CODES)[number][0]
export type Coded = { ok: true; text: string; note?: string } | { ok: false; why: string }
const bytesOf = (t: string): Uint8Array => new TextEncoder().encode(t)
const hexOf = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ')

export function encode(text: string, as: Code): string {
  switch (as) {
    case 'base64': case 'base64url': {
      const b = bytesOf(text)
      let s = ''
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
      const out = btoa(s)
      return as === 'base64' ? out : out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    }
    case 'url': return encodeURIComponent(text.toWellFormed())
    case 'html': return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
    case 'hex': return hexOf(bytesOf(text))
  }
}
function toText(b: Uint8Array): Coded {
  try { return { ok: true, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b) } } catch { return { ok: true, text: hexOf(b), note: `This holds ${b.length} bytes that are not text, so they are shown as hex.` } }
}
export function unBase64(text: string): Uint8Array | null {
  const t = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
  if (!/^[A-Za-z0-9+/]*$/.test(t) || t.length % 4 === 1) return null
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0))
}
/** `names` turns &eacute; and the like into letters. Browsers know all of them, so the window passes its own. */
export function decode(text: string, as: Code, names: (t: string) => string = (t) => t): Coded {
  switch (as) {
    case 'base64': case 'base64url': { const b = unBase64(text); return b ? toText(b) : { ok: false, why: 'This is not Base64. It uses only letters, numbers, + and /, or - and _.' } }
    case 'url': try { return { ok: true, text: decodeURIComponent(text.replace(/\+/g, ' ')) } } catch { return { ok: false, why: 'A % has to be followed by two hex digits that make a real letter.' } }
    case 'html': return { ok: true, text: names(text) }
    case 'hex': {
      const t = text.replace(/0x|\\x|[\s,:;-]/gi, '')
      if (!/^[0-9a-f]*$/i.test(t)) return { ok: false, why: 'Hex uses only 0 to 9 and A to F.' }
      if (t.length % 2) return { ok: false, why: 'There is one digit too few. Hex comes in pairs.' }
      return toText(Uint8Array.from(t.match(/../g) ?? [], (p) => parseInt(p, 16)))
    }
  }
}
export interface Token { header: Record<string, unknown>; payload: Record<string, unknown>; signature: string; times: { name: string; at: number }[] }
const TIMES: Record<string, string> = { iat: 'Made', nbf: 'Valid from', exp: 'Runs out', auth_time: 'Signed in' }
export function readJwt(text: string): Token | string {
  const parts = text.trim().replace(/^bearer\s+/i, '').split('.')
  if (parts.length !== 3) return 'A JWT has three parts with dots between them.'
  try {
    const [header, payload] = parts.slice(0, 2).map((p) => { const v: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(unBase64(p)!)); if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(); return v as Record<string, unknown> }) as [Record<string, unknown>, Record<string, unknown>]
    return { header, payload, signature: parts[2]!, times: Object.entries(TIMES).flatMap(([k, name]) => (typeof payload[k] === 'number' ? [{ name, at: (payload[k] as number) * 1000 }] : [])) }
  } catch { return 'The parts of this token could not be read. It may be cut off.' }
}
