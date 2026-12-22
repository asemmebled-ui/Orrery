import { z } from 'zod'

export const ALGORITHMS = ['md5', 'sha1', 'sha256'] as const
export type Algorithm = (typeof ALGORITHMS)[number]
export const ALGORITHM_NAMES: Record<Algorithm, string> = { md5: 'MD5', sha1: 'SHA-1', sha256: 'SHA-256' }

export const checksumData = z.array(z.object({ path: z.string(), md5: z.string(), sha1: z.string(), sha256: z.string() }))
export type Checksums = z.infer<typeof checksumData>[number]

const LENGTH: Record<number, Algorithm> = { 32: 'md5', 40: 'sha1', 64: 'sha256' }

/** Finds the hash in pasted text such as "sha256:ABC…" or "abc…  file.zip". */
export function readExpected(text: string): { algorithm: Algorithm; value: string } | null {
  for (const run of text.match(/[0-9a-f]+/gi) ?? []) {
    const algorithm = LENGTH[run.length]
    if (algorithm) return { algorithm, value: run.toLowerCase() }
  }
  return null
}
