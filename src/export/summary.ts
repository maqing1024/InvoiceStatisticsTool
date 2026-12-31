import type { InvoiceRow } from '../domain/types.ts'
import type { Translator } from '../i18n/index.ts'

export type AggRow = {
  label: string
  amount: number
  count: number
  share: number
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

export function totalAmount(rows: InvoiceRow[]): number {
  return roundMoney(rows.reduce((sum, row) => sum + (row.amount ?? 0), 0))
}

export function dateRange(rows: InvoiceRow[]): { min: string; max: string } {
  const dates = rows.map((row) => row.date).filter(Boolean).sort()
  return { min: dates[0] ?? '', max: dates[dates.length - 1] ?? '' }
}

export function aggregateBy(
  rows: InvoiceRow[],
  keyOf: (row: InvoiceRow) => string,
  sort: 'amount' | 'label' = 'amount',
): AggRow[] {
  const buckets = new Map<string, { amount: number; count: number }>()
  for (const row of rows) {
    const key = keyOf(row)
    const current = buckets.get(key) ?? { amount: 0, count: 0 }
    current.amount += row.amount ?? 0
    current.count += 1
    buckets.set(key, current)
  }
  const total = totalAmount(rows)
  const items = [...buckets.entries()].map(([label, bucket]) => ({
    label,
    amount: roundMoney(bucket.amount),
    count: bucket.count,
    share: total === 0 ? 0 : bucket.amount / total,
  }))
  if (sort === 'label') {
    items.sort((a, b) => a.label.localeCompare(b.label, 'zh'))
  } else {
    items.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label, 'zh'))
  }
  return items
}

export function personLabel(row: InvoiceRow, t: Translator): string {
  const name = row.personName.trim()
  return name || t('summary.unnamed')
}

export function uniqueLabels(rows: AggRow[]): string {
  return rows.map((row) => row.label).join(' / ')
}
