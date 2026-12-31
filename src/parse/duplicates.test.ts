import { describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import type { InvoiceRow, TextItem } from '../domain/types.ts'
import { errorRow } from './invoice.ts'
import { createImportIdentity, findDuplicate, fingerprintFile } from './duplicates.ts'

function row(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return { ...errorRow('张三_cursor.pdf', ''), error: null, platform: 'cursor', invoiceNumber: 'DEMO-001', date: '2026-09-01', expenseType: 'subscription', amount: 20, ...overrides }
}

function imported(overrides: Partial<InvoiceRow> = {}, receipt?: string) {
  const result = row(overrides)
  const items: TextItem[] = receipt ? [{ str: `Receipt number ${receipt}`, x: 30, y: 90, width: 200, height: 12 }] : []
  result.importIdentity = createImportIdentity(result, null, items)
  return result
}

describe('duplicate identity', () => {
  it('recognizes invoice numbers regardless of filename, letter case or harmless spacing', () => {
    const existing = imported()
    expect(findDuplicate(imported({ sourceFile: 'copy.pdf', invoiceNumber: ' demo - 001 ' }), [existing])).toBe(existing)
  })

  it('distinguishes platforms, invoice numbers, payments and refunds', () => {
    const existing = imported()
    for (const candidate of [imported({ platform: 'chatgpt' }), imported({ invoiceNumber: 'DEMO-002' }), imported({ expenseType: 'refund', amount: -20 })]) {
      expect(findDuplicate(candidate, [existing])).toBeUndefined()
    }
    expect(findDuplicate(imported({ expenseType: 'usage' }), [existing])).toBe(existing)
  })

  it('distinguishes partial refunds by receipt number, even when date and amount match', () => {
    const first = imported({ expenseType: 'refund', amount: -5 }, 'DEMO-REFUND-1')
    const copy = imported({ expenseType: 'refund', amount: -5 }, 'DEMO-REFUND-1')
    const second = imported({ expenseType: 'refund', amount: -5 }, 'DEMO-REFUND-2')
    expect(findDuplicate(copy, [first])).toBe(first)
    expect(findDuplicate(second, [first])).toBeUndefined()
  })

  it('reads a fragmented refund receipt number with a missing dash glyph', () => {
    const existing = imported({ expenseType: 'refund', amount: -5 }, 'DEMO-0001')
    const candidate = row({ expenseType: 'refund', amount: -5 })
    candidate.importIdentity = createImportIdentity(candidate, null, [
      { str: 'Receipt number', x: 30, y: 90, width: 100, height: 12 },
      { str: 'DEMO', x: 140, y: 90, width: 30, height: 12 },
      { str: '\u0000', x: 175, y: 90, width: 5, height: 12 },
      { str: '0001', x: 180, y: 90, width: 30, height: 12 },
    ])
    expect(findDuplicate(candidate, [existing])).toBe(existing)
  })

  it('distinguishes refund dates and amounts when no receipt number is available', () => {
    const existing = imported({ expenseType: 'refund', amount: -5 })
    expect(findDuplicate(imported({ expenseType: 'refund', amount: -5 }), [existing])).toBe(existing)
    expect(findDuplicate(imported({ expenseType: 'refund', amount: -10 }), [existing])).toBeUndefined()
    expect(findDuplicate(imported({ expenseType: 'refund', amount: -5, date: '2026-09-02' }), [existing])).toBeUndefined()
  })

  it('matches compatible legacy refund records without conflating them with the original payment', () => {
    const existing = row({ expenseType: 'refund', amount: -5 })
    expect(findDuplicate(imported({ expenseType: 'refund', amount: -5 }, 'DEMO-REFUND-1'), [existing])).toBe(existing)
    expect(findDuplicate(imported(), [existing])).toBeUndefined()
  })

  it('does not conflate missing identifiers, unknown platforms or incomplete refunds', () => {
    for (const overrides of [{ invoiceNumber: '' }, { platform: 'unknown' as const }, { expenseType: 'refund' as const, amount: null }]) {
      expect(findDuplicate(imported(overrides), [imported(overrides)])).toBeUndefined()
    }
  })

  it('keeps original document identity after manual edits and persistence', () => {
    const existing = imported()
    Object.assign(existing, { invoiceNumber: 'EDITED', platform: 'claude', amount: -99, expenseType: 'refund' })
    expect(findDuplicate(imported(), JSON.parse(JSON.stringify([existing])))).toBeDefined()
  })

  it('fingerprints identical file contents independently of filenames', async () => {
    vi.stubGlobal('crypto', webcrypto)
    try {
      const hash = await fingerprintFile(new TextEncoder().encode('same PDF data').buffer)
      const same = await fingerprintFile(new TextEncoder().encode('same PDF data').buffer)
      const different = await fingerprintFile(new TextEncoder().encode('different PDF data').buffer)
      expect(hash).toMatch(/^[a-f0-9]{64}$/)
      expect(hash).toBe(same)
      expect(hash).not.toBe(different)
      const existing = imported({ invoiceNumber: '' })
      existing.importIdentity!.fileHash = hash
      const candidate = imported({ invoiceNumber: '', sourceFile: 'renamed.pdf' })
      candidate.importIdentity!.fileHash = same
      expect(findDuplicate(candidate, [existing])).toBe(existing)
    } finally { vi.unstubAllGlobals() }
  })
})
