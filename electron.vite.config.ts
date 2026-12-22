import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import { readdirSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import type { Plugin } from 'vite'

/** Fonts, character maps and decoders pdf.js loads by name while it runs. */
function pdfAssets(): Plugin {
  const folders = { cmaps: 'cmaps', standard_fonts: 'standard_fonts', wasm: 'wasm', images: 'web/images' }
  const list = Object.entries(folders).flatMap(([to, from]) => {
    const dir = resolve('node_modules/pdfjs-dist', from)
    return readdirSync(dir).map((name) => ({ name: `pdfjs/${to}/${name}`, path: resolve(dir, name) }))
  })
  return {
    name: 'orrery-pdf-assets',
    generateBundle() {
      for (const f of list) this.emitFile({ type: 'asset', fileName: f.name, source: readFileSync(f.path) })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const found = list.find((f) => `/${f.name}` === req.url?.split('?')[0])
        if (!found) return next()
        res.setHeader('content-type', ({ '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.js': 'text/javascript' } as Record<string, string>)[extname(found.path)] ?? 'application/octet-stream')
        res.end(readFileSync(found.path))
      })
    }
  }
}

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: { index: resolve('src/main/index.ts'), worker: resolve('src/worker/index.ts') },
        output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js' }
      }
    }
  },
  preload: {
    build: { rollupOptions: { input: { index: resolve('src/preload/index.ts'), panel: resolve('src/preload/panel.ts') }, output: { format: 'cjs', entryFileNames: '[name].cjs' } } }
  },
  renderer: {
    root: 'src/renderer',
    plugins: [react(), pdfAssets()],
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html'), capture: resolve('src/renderer/capture.html'), mini: resolve('src/renderer/mini.html') } }, assetsInlineLimit: 0 }
  }
})
