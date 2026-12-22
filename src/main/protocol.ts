import { protocol, session } from 'electron'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import type { FileRegistry } from './files'

export const APP_ORIGIN = 'app://orrery'

/** React sets inline styles through the DOM, which this policy allows, so no 'unsafe-inline' is needed. */
const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self'", "font-src 'self'", "img-src 'self' blob: data:",
  "media-src 'self' blob:", "connect-src 'self'", "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
].join('; ')
const DEV_CSP = CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'").replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
  .replace("connect-src 'self'", "connect-src 'self' ws: app:").replace("img-src 'self'", "img-src 'self' app:").replace("media-src 'self'", "media-src 'self' app:")

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json',
  svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', woff: 'font/woff', wasm: 'application/wasm'
}

export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }])
}

export function serveApp(rendererDir: string, files: FileRegistry): void {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'orrery') return new Response('Not found', { status: 404 })
    if (url.pathname.startsWith('/media/')) return files.serve(url.pathname.slice(7), request)
    const target = normalize(join(rendererDir, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)))
    if (!target.startsWith(rendererDir + sep)) return new Response('Not found', { status: 404 })
    try {
      const body = await readFile(target)
      return new Response(new Uint8Array(body), {
        headers: { 'content-type': TYPES[extname(target).slice(1)] ?? 'application/octet-stream', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff' }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

export function secureSession(devOrigin: string | null): void {
  const s = session.defaultSession
  const allowed = new Set(['clipboard-sanitized-write'])
  const trusted = (url: string): boolean => url.startsWith(APP_ORIGIN) || (devOrigin !== null && url.startsWith(devOrigin))
  s.setPermissionRequestHandler((_wc, permission, done, details) => {
    const asks = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
    // The microphone and the screen, for the recorder. Never a camera.
    const recorder = permission === 'display-capture' || (permission === 'media' && !asks.includes('video'))
    done((allowed.has(permission) || recorder) && trusted(details.requestingUrl))
  })
  s.setPermissionCheckHandler((_wc, permission, origin, details) => (allowed.has(permission) || (permission === 'media' && details.mediaType !== 'video')) && trusted(origin))
  if (devOrigin) {
    s.webRequest.onHeadersReceived({ urls: [`${devOrigin}/*`] }, (details, done) => done({ responseHeaders: { ...details.responseHeaders, 'content-security-policy': [DEV_CSP] } }))
  }
}
