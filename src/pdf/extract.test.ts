import { describe, expect, it, vi } from 'vitest'

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }))
vi.mock('pdfjs-dist', () => ({ getDocument, GlobalWorkerOptions: {} }))
import { extractPdfText } from './extract.ts'

describe('multi-page PDF text', () => {
  it('keeps lines from different pages apart even when they have identical page coordinates', async () => {
    const destroy = vi.fn()
    getDocument.mockReturnValue({ promise: Promise.resolve({
      numPages: 2,
      destroy,
      getPage: async (number: number) => ({
        getViewport: () => ({ height: 800, convertToViewportPoint: (x: number, y: number) => [x, y] }),
        getTextContent: async () => ({ items: [{ str: number === 1 ? 'Receipt' : 'Marketing footer', transform: [1, 0, 0, 1, 30, 100], width: 100, height: 12 }] }),
      }),
    }) })
    const result = await extractPdfText(new ArrayBuffer(0))
    expect(result.items.map((entry) => entry.y)).toEqual([100, 920])
    expect(result.fullText).toContain('Receipt')
    expect(result.fullText).toContain('Marketing footer')
    expect(destroy).toHaveBeenCalledOnce()
  })
})
