import { acceptsUrl, parseWebUrl } from '../../shared/manifest'
import type { FileInfo } from '../../shared/ipc'
import { call, useUi } from './store'
import { isTyping } from './keys'
import { isBuilt, toolById } from './registry'

const MIME_EXT: Record<string, string> = {
  jpeg: 'jpg', 'svg+xml': 'svg', 'x-matroska': 'mkv', quicktime: 'mov', mpeg: 'mp3', 'x-ms-bmp': 'bmp', 'x-msvideo': 'avi', plain: 'txt', markdown: 'md', 'x-zip-compressed': 'zip', 'x-m4a': 'm4a', 'x-wav': 'wav'
}

/** While dragging, the browser reveals only types, so make stand-in names good enough to light the right stars. */
function namesFromDrag(items: DataTransferItemList): string[] {
  return [...items].filter((i) => i.kind === 'file').map((i) => {
    const [family, sub = ''] = i.type.split('/')
    if (i.type === 'video/mpeg') return 'x.mpg'
    return sub ? `x.${MIME_EXT[sub] ?? sub}` : family ? `x.${family}` : 'x'
  })
}

async function describe(list: readonly File[]): Promise<FileInfo[]> {
  const paths = list.map((f) => window.orrery.pathForFile(f)).filter(Boolean)
  return paths.length ? ((await call('files:describe', paths)) ?? []) : []
}

export function receive(files: FileInfo[]): void {
  if (!files.length) return
  const { route, addToolFiles, hold, go } = useUi.getState()
  if (route.screen === 'tool') return addToolFiles(route.id, files)
  if (route.screen === 'settings') go({ screen: 'home' })
  hold(files)
}

/** Wires drag and drop and paste for the whole window. Returns a cleanup function. */
export function listenForFiles(): () => void {
  let depth = 0
  const hasFiles = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false
  const enter = (e: DragEvent): void => {
    if (!hasFiles(e)) return
    e.preventDefault()
    if (++depth === 1) useUi.setState({ dragging: namesFromDrag(e.dataTransfer!.items) })
  }
  const over = (e: DragEvent): void => {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = hasFiles(e) ? 'copy' : 'none'
  }
  const leave = (e: DragEvent): void => {
    if (hasFiles(e) && --depth <= 0) {
      depth = 0
      useUi.setState({ dragging: null })
    }
  }
  const drop = (e: DragEvent): void => {
    e.preventDefault()
    depth = 0
    useUi.setState({ dragging: null })
    // Dropping straight onto a star skips the choosing step.
    const star = e.target instanceof Element ? e.target.closest('[data-tool]')?.getAttribute('data-tool') : null
    void describe([...(e.dataTransfer?.files ?? [])]).then((files) => {
      if (star && isBuilt(star) && files.length && useUi.getState().route.screen === 'home') useUi.getState().openTool(star, files)
      else receive(files)
    })
  }
  const paste = (e: ClipboardEvent): void => {
    if (isTyping(e.target)) return
    const list = [...(e.clipboardData?.files ?? [])]
    const text = e.clipboardData?.getData('text/plain') ?? ''
    if (list.length) {
      e.preventDefault()
      void (async () => {
        const onDisk = await describe(list)
        if (onDisk.length) return receive(onDisk)
        const image = list.find((f) => f.type === 'image/png')
        const saved = image && (await call('files:saveClipboardImage', new Uint8Array(await image.arrayBuffer())))
        if (saved) receive([saved])
      })()
    } else if (parseWebUrl(text)) {
      e.preventDefault()
      const { route, setToolUrl, openPalette } = useUi.getState()
      const open = route.screen === 'tool' ? toolById(route.id) : undefined
      if (open && acceptsUrl(open, parseWebUrl(text)!)) setToolUrl(open.id, text.trim())
      else openPalette(text.trim())
    }
  }
  const pairs = [['dragenter', enter], ['dragover', over], ['dragleave', leave], ['drop', drop], ['paste', paste]] as const
  for (const [name, fn] of pairs) window.addEventListener(name, fn as EventListener)
  return () => {
    for (const [name, fn] of pairs) window.removeEventListener(name, fn as EventListener)
  }
}
