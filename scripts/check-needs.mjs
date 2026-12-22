// Lists what every program and library in the built app needs from outside its own folder, and fails if a
// Microsoft Visual C++ file is among it. Those are on most PCs, but not on all.
import { openSync, readdirSync, readSync, closeSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const root = process.argv[2] ?? 'dist/win-unpacked'
const NOT_WINDOWS = /^(vcruntime|msvcp|vcomp|concrt|vccorlib|mfc)\d/i
function imports(path) {
  const fd = openSync(path, 'r')
  const read = (at, n) => { const b = Buffer.alloc(n); readSync(fd, b, 0, n, at); return b }
  try {
    const pe = read(0x3c, 4).readUInt32LE()
    if (read(pe, 4).toString('latin1') !== 'PE\0\0') return []
    const head = read(pe + 4, 20), count = head.readUInt16LE(2), size = head.readUInt16LE(16)
    const opt = read(pe + 24, size), dirs = opt.readUInt16LE(0) === 0x20b ? 112 : 96
    const sections = Array.from({ length: count }, (_, i) => { const s = read(pe + 24 + size + i * 40, 40); return { va: s.readUInt32LE(12), len: Math.max(s.readUInt32LE(8), s.readUInt32LE(16)), raw: s.readUInt32LE(20) } })
    const at = (rva) => { const s = sections.find((x) => rva >= x.va && rva < x.va + x.len); return s ? rva - s.va + s.raw : -1 }
    const names = []
    // 1 is what it needs to start, 13 is what it loads the first time it is used.
    for (const [dir, step, field] of [[1, 20, 12], [13, 32, 4]]) {
      const start = opt.length >= dirs + dir * 8 + 4 ? opt.readUInt32LE(dirs + dir * 8) : 0
      if (!start) continue
      for (let p = at(start); ; p += step) {
        const name = read(p, step).readUInt32LE(field)
        if (!name) break
        names.push(read(at(name), 80).toString('latin1').split('\0')[0])
      }
    }
    return names
  } finally { closeSync(fd) }
}
const files = readdirSync(root, { recursive: true }).map((f) => join(root, f)).filter((f) => /\.(exe|dll|node)$/i.test(f) && statSync(f).isFile())
const beside = new Map()
for (const f of files) { const d = dirname(f).toLowerCase(); beside.set(d, (beside.get(d) ?? new Set()).add(basename(f).toLowerCase())) }
let bad = 0
for (const f of files) {
  const missing = imports(f).filter((n) => NOT_WINDOWS.test(n) && !beside.get(dirname(f).toLowerCase()).has(n.toLowerCase()))
  if (missing.length) { bad++; console.log(`${f} needs ${missing.join(', ')}`) }
}
console.log(`${files.length} programs and libraries checked, ${bad} with something missing.`)
process.exit(bad ? 1 : 0)
