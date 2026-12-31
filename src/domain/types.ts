export type Platform = 'cursor' | 'chatgpt' | 'claude' | 'midjourney' | 'unknown'
export type ExpenseType = 'subscription' | 'usage' | 'refund' | 'unknown'
export type ExpenseStatus = 'paid'

export type WarningCode =
  | 'unknown_platform'
  | 'unknown_type'
  | 'missing_email'
  | 'missing_date'
  | 'missing_amount'
  | 'amount_mismatch'
  | 'no_text'
  | 'parse_error'

export type TextItem = {
  str: string
  x: number
  y: number
  width: number
  height: number
}

export type FilenameHint = {
  platform: Platform | null
  expenseType: ExpenseType | null
  amount: number | null
  nameHint: string | null
}

export type InvoiceRow = {
  importIdentity?: {
    fileHash: string | null
    documentKey: string | null
    fallbackKey: string | null
  }
  id: string
  sourceFile: string
  date: string
  platform: Platform
  expenseType: ExpenseType
  personName: string
  invoiceEmail: string
  status: ExpenseStatus
  amount: number | null
  currency: 'USD'
  invoiceNumber: string
  product: string
  period: string
  hasCredit: boolean
  taxRate: string
  notesOverride: string | null
  nameHint: string | null
  filenameAmount: number | null
  warnings: WarningCode[]
  error: string | null
}
