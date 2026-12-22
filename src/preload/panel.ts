import { contextBridge, ipcRenderer } from 'electron'

/** All that the two small windows can do. Main also checks which of them is asking. */
contextBridge.exposeInMainWorld('panel', {
  picture: () => ipcRenderer.invoke('capture:picture'),
  ready: () => ipcRenderer.send('capture:ready'),
  done: (area: unknown) => ipcRenderer.send('capture:done', area),
  state: () => ipcRenderer.invoke('mini:state'),
  act: (action: unknown) => ipcRenderer.send('mini:act', action),
  onState: (listener: (s: unknown) => void) => { ipcRenderer.on('mini:changed', (_e, s: unknown) => listener(s)) }
})
