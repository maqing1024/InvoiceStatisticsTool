import type { InvoiceRow } from '../domain/types.ts'
import type { Translator } from '../i18n/index.ts'
import { parseEnglishDate } from './stripe.ts'

export function normalizePeriod(period: string): string {
  const full = period.match(/^([A-Za-z]+\s+\d{1,2},?\s*\d{4})\s*[–—-]\s*([A-Za-z]+\s+\d{1,2},?\s*\d{4})$/)
  if (full) {
    const start = parseEnglishDate(full[1])
    const end = parseEnglishDate(full[2])
    if (start && end) return `${start}~${end}`
  }
  const range = period.match(
    /^([A-Za-z]+)\s+(\d{1,2})\s*[–—-]\s*([A-Za-z]+)\s+(\d{1,2}),?\s*(\d{4})$/,
  )
  if (range) {
    const start = parseEnglishDate(`${range[1]} ${range[2]}, ${range[5]}`)
    const end = parseEnglishDate(`${range[3]} ${range[4]}, ${range[5]}`)
    if (start && end) return `${start}~${end}`
  }
  const iso = period.match(/^(\d{4}-\d{2}-\d{2})\s*[–—~-]\s*(\d{4}-\d{2}-\d{2})$/)
  if (iso) return `${iso[1]}~${iso[2]}`
  return period.replace(/\s*[–—-]\s*/g, '~').replace(/\s+/g, ' ').trim()
}

export function formatNotes(row: InvoiceRow, t: Translator): string {
  if (row.notesOverride !== null) return row.notesOverride

  const parts: string[] = []
  if (row.invoiceNumber) {
    parts.push(t('notes.invoice', { n: row.invoiceNumber }))
  }
  if (row.product && row.period) {
    parts.push(t('notes.productPeriod', { product: row.product, period: normalizePeriod(row.period) }))
  } else if (row.product) {
    parts.push(row.product)
  }
  if (row.hasCredit) {
    parts.push(t('notes.withCredit'))
  }
  if (row.taxRate) {
    parts.push(/9\.1/.test(row.taxRate) ? t('notes.waTax', { rate: row.taxRate }) : t('notes.tax', { rate: row.taxRate }))
  }
  return parts.join(t('notes.sep'))
}
