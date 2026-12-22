// Fetches the models the tests use, about 270 MB, into resources/models. The app fetches its own copy.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MODELS } from '../src/shared/models.ts'

const dir = 'resources/models'
mkdirSync(dir, { recursive: true })
const sum = (b) => createHash('sha256').update(b).digest('hex')
await Promise.all(Object.values(MODELS).map(async (m) => {
  const to = join(dir, `${m.id}.part`)
  if (existsSync(to) && sum(readFileSync(to)) === m.sha256) return console.log(`${m.name} is already in place.`)
  const r = await fetch(m.url)
  if (!r.ok) throw new Error(`${m.name}: HTTP ${r.status}`)
  const data = Buffer.from(await r.arrayBuffer())
  if (sum(data) !== m.sha256) throw new Error(`${m.name}: checksum mismatch`)
  writeFileSync(to, data)
  console.log(`${m.name}: ${(data.length / 1e6).toFixed(0)} MB, checksum OK`)
}))
