// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorRow } from '../parse/invoice.ts'
import { loadInvoices, saveInvoices } from './invoices.ts'

const key = 'invoice-tool-invoices'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('invoice persistence', () => {
  it('restores every row field including manual blanks, zero amounts, notes and errors', () => {
    const rows = [
      { ...errorRow('张三_cursor.pdf', 'Unreadable PDF'), amount: 0, notesOverride: '', personName: '', hasCredit: true },
      { ...errorRow('李四_ChatGPT.pdf', 'Missing text'), amount: null, notesOverride: '人工备注', filenameAmount: 12.34 },
    ]
    expect(saveInvoices(rows)).toBe(true)
    expect(loadInvoices()).toEqual({ rows, failed: false })
  })

  it('clears only the invoice records and leaves existing preferences intact', () => {
    localStorage.setItem('invoice-tool-email-names', '{"one@example.com":"张三"}')
    localStorage.setItem('invoice-tool-lang', 'en')
    saveInvoices([errorRow('张三_cursor.pdf', 'Invalid PDF')])
    expect(saveInvoices([])).toBe(true)
    expect(localStorage.getItem(key)).toBeNull()
    expect(loadInvoices()).toEqual({ rows: [], failed: false })
    expect(localStorage.getItem('invoice-tool-email-names')).not.toBeNull()
    expect(localStorage.getItem('invoice-tool-lang')).toBe('en')
  })

  it('preserves immutable duplicate-detection metadata alongside edited records', () => {
    const rows = [{ ...errorRow('张三_cursor.pdf', 'error'), personName: '修改后姓名',
      importIdentity: { fileHash: 'a'.repeat(64), documentKey: '["cursor","payment","DEMO-001"]', fallbackKey: '["cursor","payment","DEMO-001"]' } }]
    expect(saveInvoices(rows)).toBe(true)
    expect(loadInvoices()).toEqual({ rows, failed: false })
  })

  it.each([
    'not json',
    JSON.stringify({ version: 2, rows: [] }),
    JSON.stringify({ version: 1, rows: [{ id: 'incomplete' }] }),
    JSON.stringify({ version: 1, rows: [{ ...errorRow('sample.pdf', 'error'), platform: 'invalid' }] }),
    JSON.stringify({ version: 1, rows: [{ ...errorRow('sample.pdf', 'error'), amount: '20' }] }),
  ])('handles malformed or incompatible saved data without deleting it', (raw) => {
    localStorage.setItem(key, raw)
    expect(loadInvoices()).toEqual({ rows: [], failed: true })
    expect(localStorage.getItem(key)).toBe(raw)
  })

  it('reports storage failures and retains the last successful snapshot', () => {
    const rows = [errorRow('张三_cursor.pdf', 'error')]
    saveInvoices(rows)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    expect(saveInvoices([{ ...rows[0], personName: '李四' }])).toBe(false)
    expect(loadInvoices().rows).toEqual(rows)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('Blocked') })
    expect(saveInvoices([])).toBe(false)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked') })
    expect(loadInvoices()).toEqual({ rows: [], failed: true })
  })
})
