import { z } from 'zod'
export const unlockOptions = z.object({ password: z.string().max(500).regex(/^[^\r\n]*$/, 'A password cannot contain a line break') })
