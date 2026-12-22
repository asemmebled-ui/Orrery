import { formatBytes } from '../../shared/format'
import type { JobView } from '../../shared/ipc'
import type { ModelSpec } from '../../shared/models'
import { useQuery } from '../lib/query'
import { call, useUi } from '../lib/store'

export interface ModelInfo { ready: boolean; size: number; got: number }

/** Whether a tool's model is on this PC. Asks again each time a job of the tool changes state. */
export function useModel(toolId: string, job: JobView | undefined): ModelInfo | null {
  const got = useQuery<ModelInfo>(toolId, 'model', { after: `${job?.id ?? ''} ${job?.status ?? ''}` })
  return got.data ?? null
}

/** A job that only fetched the model has nothing to show, so the tool goes back to the picture. */
export const onlyFetched = (job: JobView | undefined): boolean => job?.status === 'done' && !job.outputs.length && !job.warnings.length

export async function fetchModel(toolId: string, spec: ModelSpec, options: object): Promise<void> {
  const id = await call('jobs:start', { toolId, files: [], options: options as Record<string, unknown>, title: `Fetching ${spec.name}` })
  if (id) useUi.getState().setToolJob(toolId, id)
}

export const fetchLabel = (spec: ModelSpec, m: ModelInfo | null): string => (m && m.got >= spec.size ? 'Set up the model' : m?.got ? `Carry on, ${formatBytes(spec.size - m.got)} left` : `Fetch the model, ${formatBytes(spec.size)}`)

export function ModelCard({ spec, info }: { spec: ModelSpec; info: ModelInfo }) {
  return (
    <div className="outcome">
      <h2 className="display">One download, then it works offline</h2>
      <p>This tool uses a model that runs on this PC. Your pictures are never sent anywhere.</p>
      <dl className="ledger model-facts">
        <div><dt>Model</dt><dd>{spec.name}</dd></div>
        <div><dt>Size</dt><dd className="mono">{formatBytes(spec.size)}</dd></div>
        <div><dt>Needs</dt><dd>{spec.needs}</dd></div>
        <div><dt>Licence</dt><dd>{spec.licence}</dd></div>
      </dl>
      <p>It comes from the project's own page on GitHub, and its checksum is checked before it is used.</p>
      {info.got > 0 && info.got < spec.size && <p>{formatBytes(info.got)} is here already. It carries on from there.</p>}
      <p className="dim">You can remove it again in Settings.</p>
    </div>
  )
}
