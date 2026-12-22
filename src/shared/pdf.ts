export interface PdfState {
  /** locked: needs a password to open. limited: opens, but forbids some things. open: no protection. */
  state: 'locked' | 'limited' | 'open'
  opens: boolean
  pages: number | null
  /** What the file forbids, in plain words. */
  limits: string[]
  /** The password that worked. Never sent to the interface. */
  key: string
}
export type PdfSummary = Omit<PdfState, 'key'>
