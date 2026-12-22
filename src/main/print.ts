import { BrowserWindow, session } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Prints a finished page to PDF in a hidden window that can run nothing and reach nothing but that page. */
export async function printPage(dir: string, html: string): Promise<string> {
  await mkdir(dir, { recursive: true })
  const [from, to] = [join(dir, `${randomUUID()}.html`), join(dir, `${randomUUID()}.pdf`)]
  await writeFile(from, html)
  const own = pathToFileURL(from).href
  const quiet = session.fromPartition(`print-${randomUUID()}`)
  quiet.webRequest.onBeforeRequest((d, done) => done({ cancel: d.url !== own && !d.url.startsWith('data:image/') }))
  const w = new BrowserWindow({ show: false, webPreferences: { session: quiet, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
  try {
    await w.loadURL(own)
    await writeFile(to, await w.webContents.printToPDF({ pageSize: 'A4', margins: { top: 0.8, bottom: 0.8, left: 0.8, right: 0.8 }, printBackground: true, generateTaggedPDF: true, generateDocumentOutline: true }))
    return to
  } finally {
    w.destroy()
    await rm(from, { force: true })
  }
}
