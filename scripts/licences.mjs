// Collects the licence of every package that ships inside Orrery into licences/Packages.txt.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const files = readdirSync('src', { recursive: true }).filter((f) => /\.(tsx?|css|html)$/.test(f)).map((f) => readFileSync(join('src', f), 'utf8'))
const named = new Set(files.flatMap((t) => [...t.matchAll(/(?:from|import|require\(|import\(|resolve\()\s*['"]((?:@[\w.-]+\/)?[a-z][\w.-]*)/g)].map((m) => m[1])))
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const roots = [...new Set([...Object.keys(pkg.dependencies), ...[...named].filter((n) => existsSync(join('node_modules', n, 'package.json')))])].filter((n) => n !== 'electron')
const seen = new Map()
const visit = (name, from) => {
  const nested = join(from, 'node_modules', name)
  const dir = existsSync(join(nested, 'package.json')) ? nested : join('node_modules', name)
  if (seen.has(dir) || !existsSync(join(dir, 'package.json'))) return
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  seen.set(dir, p)
  for (const d of Object.keys({ ...p.dependencies, ...p.optionalDependencies })) visit(d, dir)
}
for (const r of roots) visit(r, '.')
const without = []
const MIT = (who) => `The package comes without a separate text. This is the MIT licence it names.\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`
const parts = [...seen].sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([dir, p]) => {
  const texts = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)).map((f) => readFileSync(join(dir, f), 'utf8').trim())
  if (!texts.length) without.push(p.name)
  const repo = typeof p.repository === 'string' ? p.repository : (p.repository?.url ?? p.homepage ?? '')
  return `${'='.repeat(78)}\n${p.name} ${p.version}\nLicence: ${typeof p.license === 'string' ? p.license : JSON.stringify(p.license ?? p.licenses ?? 'not stated')}\nSource: ${repo.replace(/^git\+/, '')}\n\n${texts.join('\n\n') || (p.license === 'MIT' ? MIT((typeof p.author === 'string' ? p.author : p.author?.name) ?? `the authors of ${p.name}`) : 'The package comes without a separate licence text.')}\n`
})
writeFileSync('licences/Packages.txt', parts.join('\n').replace(/\r\n/g, '\n'))
console.log(`${parts.length} packages. Without a text of their own: ${without.join(', ') || 'none'}`)
