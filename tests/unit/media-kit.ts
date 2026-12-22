import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { tool } from './helpers'

export interface Stream { codec_type: string; codec_name: string; width?: number; height?: number; pix_fmt?: string; codec_tag_string?: string; channels?: number; sample_rate?: string; duration?: string; avg_frame_rate?: string; color_transfer?: string; tags?: Record<string, string>; disposition?: Record<string, number> }
export interface About { format: { duration: string; tags?: Record<string, string> }; streams: Stream[] }
export const about = async (p: string): Promise<About> => JSON.parse(await tool('ffmpeg/ffprobe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', p])) as About
export const kinds = (a: About): string[] => a.streams.map((s) => s.codec_name)
export const seconds = (a: About): number => Number(a.format.duration)

export function kit(name: string) {
  const dir = mkdtempSync(join(tmpdir(), `orrery ${name} 日本語 🎬 `))
  const at = (n: string): string => join(dir, n)
  const make = (n: string, args: string[]): Promise<string> => tool('ffmpeg/ffmpeg', ['-v', 'error', ...args, '-y', at(n)])
  let looks = 0
  /** The picture at one moment. */
  const frame = async (file: string, t: number) => {
    const to = at(`look-${looks++}.png`)
    await tool('ffmpeg/ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-update', '1', '-y', to])
    const { data, info } = await sharp(to).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    return { data, width: info.width, height: info.height, at: (x: number, y: number): number[] => { const i = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * 3; return [...data.subarray(i, i + 3)] } }
  }
  /** Sound as numbers from -1 to 1, in one channel at 8000 a second. */
  const wave = async (file: string, stream = 0): Promise<Float32Array> => {
    const to = at(`wave-${looks++}.raw`)
    await tool('ffmpeg/ffmpeg', ['-v', 'error', '-i', file, '-map', `0:a:${stream}`, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-y', to])
    const b = await readFile(to)
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength - (b.byteLength % 4)))
  }
  return { dir, at, make, frame, wave }
}
/** How strong one pitch is between two moments. */
export function pitch(w: Float32Array, hz: number, from: number, to: number): number {
  const [a, b] = [Math.floor(from * 8000), Math.min(w.length, Math.floor(to * 8000))]
  let [re, im] = [0, 0]
  for (let i = a; i < b; i++) { re += w[i]! * Math.cos((2 * Math.PI * hz * i) / 8000); im += w[i]! * Math.sin((2 * Math.PI * hz * i) / 8000) }
  return (2 * Math.hypot(re, im)) / Math.max(1, b - a)
}
export const near = (a: number[], b: number[], by = 24): boolean => a.every((v, i) => Math.abs(v - b[i]!) <= by)
