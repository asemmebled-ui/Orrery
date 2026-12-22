import { z } from 'zod'
export const mergeOptions = z.object({ name: z.string().max(150).default('') })
