import type { InvoiceRow, TextItem } from '../domain/types.ts'
import { groupLines } from './stripe.ts'

function normalizedId(value: string): string {
  return value.normalize('NFKC').replace(/[\u0000\u2010-\u2015]/g, '-').replace(/\s+/g, '').toUpperCase()
}

function fallbackKey(row: InvoiceRow): string | null {
  const number = normalizedId(row.invoiceNumber)
  if (!number || row.platform === 'unknown') return null
  const refund = row.expenseType === 'refund' || (row.amount !== null && row.amount < 0)
  if (!refund) return JSON.stringify([row.platform, 'payment', number])
  if (!row.date || row.amount === null) return null
  return JSON.stringify([row.platform, 'refund', number, row.date, Math.abs(row.amount).toFixed(2)])
}

export async function fingerprintFile(data: ArrayBuffer): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    // Invoice identifiers remain available when file hashing is unsupported.
    return null
  }
}

export function createImportIdentity(row: InvoiceRow, fileHash: string | null, items: TextItem[]): NonNullable<InvoiceRow['importIdentity']> {
  const fallback = fallbackKey(row)
  const refund = row.expenseType === 'refund' || (row.amount !== null && row.amount < 0)
  let documentKey = fallback
  if (refund && row.platform !== 'unknown') {
    const line = groupLines(items).find((entry) => /^receipt\s+number\b/i.test(entry.text))
    const receipt = line?.text.replace(/^receipt\s+number\s*:?\s*/i, '').trim()
      .normalize('NFKC').replace(/\s*[\u0000\u2010-\u2015-]\s*/g, '-').match(/^[A-Z0-9][A-Z0-9-]{3,}/i)?.[0]
    if (receipt) documentKey = JSON.stringify([row.platform, 'refund-receipt', normalizedId(row.invoiceNumber), normalizedId(receipt)])
  }
  return { fileHash, documentKey, fallbackKey: fallback }
}

export function findDuplicate(candidate: InvoiceRow, existing: InvoiceRow[]): InvoiceRow | undefined {
  const identity = candidate.importIdentity
  const key = identity ? identity.documentKey : fallbackKey(candidate)
  return existing.find((row) => {
    const saved = row.importIdentity
    if (identity?.fileHash && saved?.fileHash === identity.fileHash) return true
    const savedKey = saved ? saved.documentKey : fallbackKey(row)
    if (key && savedKey === key) return true
    // Older saved rows have no immutable import metadata or receipt number.
    return !saved && !!identity?.fallbackKey && identity.fallbackKey === savedKey
  })
}
