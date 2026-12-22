import { useEffect, useRef, useState } from 'react'
import { drawPage, inTurn, openPdf } from '../lib/pdf'
import { Icon } from './Icon'

/** The first page of a PDF, or a plain sheet when it cannot be shown. */
export function PdfThumb({ url, size, width, skip }: { url: string; size: number; width: number; skip: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (skip) return
    let gone = false
    void inTurn(async () => {
      if (gone) return
      const task = await openPdf(url, size)
      try {
        const doc = await task.promise
        const page = await doc.getPage(1)
        if (canvas.current && !gone) await drawPage(page, canvas.current, width)
        if (!gone) setReady(true)
      } finally {
        await task.destroy()
      }
    }).catch(() => { /* the row already says what is wrong */ })
    return () => { gone = true }
  }, [url, size, width, skip])
  return (
    <span className="paper-thumb" style={{ width }}>
      <canvas ref={canvas} hidden={!ready} />
      {!ready && <Icon path="M6 3h9l4 4v14H6z M15 3v4h4" size={26} />}
    </span>
  )
}
