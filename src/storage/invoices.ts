import type { InvoiceRow } from '../domain/types.ts'

const STORAGE_KEY = 'invoice-tool-invoices'
const VERSION = 1
const PLATFORMS = ['cursor', 'chatgpt', 'claude', 'midjourney', 'unknown']
const TYPES = ['subscription', 'usage', 'refund', 'unknown']
const WARNINGS = ['unknown_platform', 'unknown_type', 'missing_email', 'missing_date', 'missing_amount', 'amount_mismatch', 'no_text', 'parse_error']

function isInvoiceRow(value: unknown): value is InvoiceRow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  const strings = ['id', 'sourceFile', 'date', 'personName', 'invoiceEmail', 'invoiceNumber', 'product', 'period', 'taxRate']
  const nullableStrings = ['notesOverride', 'nameHint', 'error']
  const amounts = ['amount', 'filenameAmount']
  const identity = row.importIdentity
  const validIdentity = identity === undefined || (!!identity && typeof identity === 'object' && !Array.isArray(identity) &&
    'fileHash' in identity && (identity.fileHash === null || (typeof identity.fileHash === 'string' && /^[a-f0-9]{64}$/.test(identity.fileHash))) &&
    'documentKey' in identity && (identity.documentKey === null || typeof identity.documentKey === 'string') &&
    'fallbackKey' in identity && (identity.fallbackKey === null || typeof identity.fallbackKey === 'string'))
  return strings.every((key) => typeof row[key] === 'string') &&
    row.id !== '' &&
    nullableStrings.every((key) => row[key] === null || typeof row[key] === 'string') &&
    amounts.every((key) => row[key] === null || (typeof row[key] === 'number' && Number.isFinite(row[key]))) &&
    typeof row.platform === 'string' && PLATFORMS.includes(row.platform) &&
    typeof row.expenseType === 'string' && TYPES.includes(row.expenseType) &&
    row.status === 'paid' && row.currency === 'USD' && typeof row.hasCredit === 'boolean' && validIdentity &&
    Array.isArray(row.warnings) && row.warnings.every((warning) => typeof warning === 'string' && WARNINGS.includes(warning))
}

export function loadInvoices(): { rows: InvoiceRow[]; failed: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) return { rows: [], failed: false }
    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object' || !('version' in saved) || saved.version !== VERSION ||
      !('rows' in saved) || !Array.isArray(saved.rows) || !saved.rows.every(isInvoiceRow) ||
      new Set(saved.rows.map((row) => row.id)).size !== saved.rows.length) {
      return { rows: [], failed: true }
    }
    return { rows: saved.rows, failed: false }
  } catch {
    return { rows: [], failed: true }
  }
}

export function saveInvoices(rows: InvoiceRow[]): boolean {
  try {
    if (rows.length === 0) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, rows }))
    return true
  } catch {
    return false
  }
}
