import type { Backend } from '../shared/backend'
import type { FromWorker, ToWorker } from '../shared/worker-protocol'
import { runBackend, runQuery } from './run'

const backends = import.meta.glob<{ default: Backend }>('../tools/*/backend.ts')
const port = process.parentPort
const send = (m: FromWorker): void => port.postMessage(m)
let current: AbortController | null = null

port.on('message', ({ data }: { data: ToWorker }) => {
  if (data.type === 'cancel') return current?.abort(new Error('Cancelled'))
  void (async () => {
    const controller = (current = new AbortController())
    const load = backends[`../tools/${data.toolId}/backend.ts`]
    if (!load) return send({ type: 'failed', message: 'This tool has no processing step.', hint: '', detail: data.toolId })
    try {
      const backend = (await load()).default
      await (data.type === 'query' ? runQuery(backend, data, send, controller.signal) : runBackend(backend, data, send, controller.signal))
    } catch (e) {
      send({ type: 'failed', message: 'The tool could not start.', hint: 'Restart Orrery and try again.', detail: String(e) })
    }
  })()
})
