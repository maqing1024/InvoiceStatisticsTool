import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { TextItem } from '../domain/types.ts'

GlobalWorkerOptions.workerSrc = workerSrc

type PdfTextItem = {
  str: string
  transform: number[]
  width: number
  height: number
  hasEOL?: boolean
}

function isPdfTextItem(item: unknown): item is PdfTextItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    'transform' in item &&
    Array.isArray((item as PdfTextItem).transform)
  )
}

export async function extractPdfText(data: ArrayBuffer): Promise<{
  items: TextItem[]
  fullText: string
}> {
  const task = getDocument({
    data: new Uint8Array(data.slice(0)),
    disableRange: true,
    disableStream: true,
  })
  const doc = await task.promise
  const items: TextItem[] = []
  const pages: string[] = []
  let pageOffset = 0

  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const parts: string[] = []

      for (const raw of content.items) {
        if (!isPdfTextItem(raw) || !raw.str) continue
        const x = raw.transform[4]
        const y = raw.transform[5]
        const [vx, vy] = viewport.convertToViewportPoint(x, y)
        items.push({
          str: raw.str,
          x: vx,
          y: vy + pageOffset,
          width: raw.width,
          height: raw.height,
        })
        parts.push(raw.str)
        if (raw.hasEOL) parts.push('\n')
        else parts.push(' ')
      }
      pages.push(parts.join(''))
      pageOffset += viewport.height + 20
    }
  } finally {
    await doc.destroy()
  }

  return { items, fullText: pages.join('\n') }
}
