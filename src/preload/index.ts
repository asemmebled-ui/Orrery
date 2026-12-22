import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { OrreryApi, Result } from '../shared/ipc'

const EVENTS = new Set(['state', 'jobs', 'summon', 'stopRecording', 'captured', 'history', 'handed', 'open', 'problem', 'clips', 'focus'])

const api: OrreryApi = {
  call: async (channel, ...args) => {
    const result = (await ipcRenderer.invoke(channel, args[0])) as Result<never>
    if (!result.ok) throw new Error(result.error)
    return result.value
  },
  on: (event, listener) => {
    if (!EVENTS.has(event)) throw new Error('Unknown event')
    const handler = (_e: unknown, payload: unknown): void => listener(payload as Parameters<typeof listener>[0])
    ipcRenderer.on(event, handler)
    return () => void ipcRenderer.off(event, handler)
  },
  pathForFile: (file) => webUtils.getPathForFile(file)
}

contextBridge.exposeInMainWorld('orrery', api)
