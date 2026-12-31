import type { InvoiceRow } from '../domain/types.ts'

export function emailKey(email: string): string {
  return email.trim().toLowerCase()
}

export function rememberPerson(
  map: Record<string, string>,
  email: string,
  name: string,
): Record<string, string> {
  const key = emailKey(email)
  const trimmed = name.trim()
  if (!key || !trimmed) return map
  return { ...map, [key]: trimmed }
}

export function lookupPerson(map: Record<string, string>, email: string): string {
  return map[emailKey(email)] ?? ''
}

export function fillEmptyPersons(rows: InvoiceRow[], map: Record<string, string>): void {
  for (const row of rows) {
    if (row.personName.trim()) continue
    const name = lookupPerson(map, row.invoiceEmail)
    if (name) row.personName = name
  }
}

/** 仅应在姓名确认后调用：只填同邮箱的空单元格，不覆盖已填姓名。 */
export function applyPersonToSameEmail(
  rows: InvoiceRow[],
  sourceId: string,
  email: string,
  name: string,
): InvoiceRow[] {
  const key = emailKey(email)
  const trimmed = name.trim()
  if (!key || !trimmed) return []
  const changed: InvoiceRow[] = []
  for (const row of rows) {
    if (row.id === sourceId) continue
    if (emailKey(row.invoiceEmail) !== key) continue
    if (row.personName.trim() === '') {
      row.personName = trimmed
      changed.push(row)
    }
  }
  return changed
}

const STORAGE_KEY = 'invoice-tool-email-names'

export function loadPersonMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const map: Record<string, string> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim()) map[key] = value.trim()
    }
    return map
  } catch {
    return {}
  }
}

export function savePersonMap(map: Record<string, string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Invoice persistence reports storage failures without interrupting editing.
  }
}
