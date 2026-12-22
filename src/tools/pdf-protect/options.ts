import { z } from 'zod'
// qpdf reads its settings line by line, so a line break must never get through.
const password = z.string().max(120).regex(/^[^\r\n]*$/)
export const protectOptions = z.object({
  password, owner: password,
  print: z.boolean(), copy: z.boolean(), edit: z.boolean()
})
export type ProtectOptions = z.infer<typeof protectOptions>
