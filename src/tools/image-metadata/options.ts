import { z } from 'zod'
export const stripOptions = z.object({ what: z.enum(['all', 'place']) })
export interface Detail { group: string; name: string; value: string; /** Says where the picture was taken. */ place: boolean }
export interface Details { of: string; list: Detail[]; where: { lat: number; lon: number } | null; /** Bytes hidden after the end of the picture. */ extra: number }
