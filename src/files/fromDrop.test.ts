import { describe, expect, it } from 'vitest'
import { isInvoicePdf } from './fromDrop.ts'

function file(name: string): File {
  return new File(['%PDF'], name, { type: 'application/pdf' })
}

describe('isInvoicePdf', () => {
  it('accepts pdf files and skips hidden or non-pdf names', () => {
    expect(isInvoicePdf(file('张三_cursor.pdf'))).toBe(true)
    expect(isInvoicePdf(file('Invoice.PDF'))).toBe(true)
    expect(isInvoicePdf(file('.DS_Store'))).toBe(false)
    expect(isInvoicePdf(file('notes.txt'))).toBe(false)
  })
})
