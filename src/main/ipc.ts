import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { requests, type Channel, type Responses, type Result } from '../shared/ipc'

export type Handlers = { [C in Channel]: (input: z.output<(typeof requests)[C]>) => Responses[C] | Promise<Responses[C]> }

/** Registers every handler behind the same two checks: who is asking, and whether the request has the right shape. */
export function registerIpc(handlers: Handlers, isTrusted: (e: IpcMainInvokeEvent) => boolean): void {
  for (const channel of Object.keys(requests) as Channel[]) {
    ipcMain.handle(channel, async (event, input: unknown): Promise<Result<unknown>> => {
      if (!isTrusted(event)) return { ok: false, error: 'This request did not come from Orrery.' }
      const parsed = requests[channel].safeParse(input)
      if (!parsed.success) return { ok: false, error: `That request was not valid. ${z.prettifyError(parsed.error)}` }
      try {
        const run = handlers[channel] as (i: unknown) => unknown
        return { ok: true, value: await run(parsed.data) }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) }
      }
    })
  }
}
