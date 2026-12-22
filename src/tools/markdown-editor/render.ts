import katex from 'katex'
import { Marked, type TokenizerAndRendererExtension } from 'marked'

const maths = (source: string, block: boolean): string => {
  // MathML needs no fonts or styles of its own, and it stays maths when copied or read aloud.
  const html = katex.renderToString(source, { displayMode: block, output: 'mathml', throwOnError: false, strict: false, trust: false, maxExpand: 500, maxSize: 20 })
  return block ? `<div class="maths">${html}</div>` : html
}
const block: TokenizerAndRendererExtension = {
  name: 'mathsBlock', level: 'block', start: (s) => /(^|\n) {0,3}\$\$/.exec(s)?.index,
  tokenizer: (s) => { const m = /^ {0,3}\$\$([\s\S]+?)\$\$[^\S\n]*(?:\n|$)/.exec(s); return m ? { type: 'mathsBlock', raw: m[0], text: m[1]!.trim() } : undefined },
  renderer: (t) => maths(t['text'] as string, true)
}
const inline: TokenizerAndRendererExtension = {
  name: 'mathsInline', level: 'inline', start: (s) => s.indexOf('$') < 0 ? undefined : s.indexOf('$'),
  // "$5 and $10" is money: the signs have to hug the maths, and no digit may follow the last one.
  tokenizer: (s) => { const m = /^\$\$([^$\n]+?)\$\$/.exec(s) ?? /^\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(s); return m ? { type: 'mathsInline', raw: m[0], text: m[1]! } : undefined },
  renderer: (t) => maths(t['text'] as string, false)
}
const marked = new Marked({ gfm: true, breaks: false, async: false })
marked.use({ extensions: [block, inline] })

/** Not safe to show yet. Whatever puts this on a page has to clean it first. */
// A task's tick box says what it means to a screen reader.
marked.use({ renderer: { checkbox: ({ checked }) => `<input type="checkbox" disabled${checked ? ' checked' : ''} aria-label="${checked ? 'Done' : 'Not done'}"> ` } })
export const toHtml = (md: string): string => marked.parse(md) as string
export const titleOf = (md: string): string => /^\s{0,3}#{1,3}\s+(.+?)\s*#*\s*$/m.exec(md)?.[1]?.replace(/[*_`$[\]]/g, '').trim() || 'Untitled'

const escape = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** A page that stands on its own, with its looks inside and nothing to fetch or run. */
export const page = (title: string, body: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https:">
<title>${escape(title)}</title>
<style>
body { max-width: 44rem; margin: 3rem auto; padding: 0 1.25rem; font: 17px/1.6 Georgia, 'Times New Roman', serif; color: #1d1d1b; background: #fff; }
h1, h2, h3, h4 { line-height: 1.25; margin: 1.8em 0 0.5em; } h1 { margin-top: 0; font-size: 2em; }
pre, code { font-family: Consolas, 'Cascadia Mono', monospace; font-size: 0.88em; } pre { padding: 0.9em 1em; background: #f4f2ec; overflow-x: auto; white-space: pre-wrap; } code { background: #f4f2ec; padding: 0.1em 0.3em; } pre code { padding: 0; }
blockquote { margin: 1em 0; padding-left: 1em; border-left: 3px solid #b9a77c; color: #55524a; }
table { border-collapse: collapse; } th, td { border: 1px solid #ccc6b6; padding: 0.35em 0.7em; } th { background: #f4f2ec; }
img { max-width: 100%; } a { color: #245a8a; } hr { border: 0; border-top: 1px solid #ccc6b6; } .maths { text-align: center; margin: 1em 0; overflow-x: auto; } li:has(> input) { list-style: none; margin-left: -1.3em; }
@media print { body { margin: 0; max-width: none; padding: 0; font-size: 11.5pt; } h1, h2, h3 { break-after: avoid; } pre, table, blockquote, .maths { break-inside: avoid; } }
</style>
</head>
<body>
${body}
</body>
</html>
`
