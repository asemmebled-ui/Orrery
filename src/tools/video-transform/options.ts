import { z } from 'zod'
import { area } from '../../shared/crop'
export const transformOptions = z.object({
  mirror: z.boolean(), flip: z.boolean(),
  /** Quarter turns to the right, after mirroring. */
  turn: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  /** In pixels of the turned picture. */
  crop: area.nullable(),
  /** Shorter side in pixels. Null keeps the size. */
  res: z.number().int().min(16).max(4320).nullable(),
  speed: z.number().min(0.25).max(8),
  sound: z.boolean(),
  quality: z.enum(['high', 'good', 'small']),
  card: z.boolean()
})
export type TransformOptions = z.infer<typeof transformOptions>
export const PLAIN: TransformOptions = { mirror: false, flip: false, turn: 0, crop: null, res: null, speed: 1, sound: true, quality: 'good', card: true }
export const changes = (o: TransformOptions): boolean => o.mirror || o.flip || o.turn !== 0 || o.crop !== null || o.res !== null || o.speed !== 1

const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2)
/** Final size. Video needs even numbers. */
export function resultSize(from: { width: number; height: number }, o: TransformOptions): { width: number; height: number } {
  const turned = o.turn % 2 ? { width: from.height, height: from.width } : from
  const cut = o.crop ?? turned
  const k = o.res ? o.res / Math.min(cut.width, cut.height) : 1
  return { width: even(cut.width * k), height: even(cut.height * k) }
}
