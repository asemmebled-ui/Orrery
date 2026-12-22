// Draws the app icon and packs it as PNG and ICO.
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const svg = (size) => {
  const small = size <= 32
  const line = small ? 20 : 9
  const teeth = Array.from({ length: 48 }, (_, i) => `<path d="M256 34v18" transform="rotate(${(i * 360) / 48} 256 256)"/>`).join('')
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <circle cx="256" cy="256" r="252" fill="#0f1c30"/>
  <g fill="none" stroke="#d0a85e">
    ${small ? '' : `<g stroke-width="8">${teeth}</g>`}
    <circle cx="256" cy="256" r="${small ? 226 : 214}" stroke-width="${line}"/>
    <circle cx="256" cy="256" r="124" stroke-width="${line}"/>
    <path d="M256 256 400 112" stroke-width="${line}"/>
    ${small ? '' : '<path d="M256 256 168 344" stroke-width="9"/>'}
  </g>
  <circle cx="256" cy="256" r="${small ? 58 : 48}" fill="#d0a85e"/>
  <circle cx="404" cy="108" r="${small ? 54 : 42}" fill="#efe7d4"/>
  <circle cx="168" cy="344" r="${small ? 40 : 27}" fill="#74c7b5"/>
</svg>`)
}

mkdirSync('build', { recursive: true })
const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = await Promise.all(sizes.map((s) => sharp(svg(s), { density: 300 }).resize(s, s).png().toBuffer()))
const head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(sizes.length, 4)
let offset = head.length
sizes.forEach((s, i) => {
  const at = 6 + 16 * i
  head.writeUInt8(s % 256, at)
  head.writeUInt8(s % 256, at + 1)
  head.writeUInt16LE(1, at + 4)
  head.writeUInt16LE(32, at + 6)
  head.writeUInt32LE(images[i].length, at + 8)
  head.writeUInt32LE(offset, at + 12)
  offset += images[i].length
})
writeFileSync('build/icon.ico', Buffer.concat([head, ...images]))
await sharp(svg(512), { density: 300 }).resize(512, 512).png().toFile('build/icon.png')
console.log('Icon written to build/')
