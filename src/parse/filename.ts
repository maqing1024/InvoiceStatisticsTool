import type { ExpenseType, FilenameHint, Platform } from '../domain/types.ts'
import { filenamePlatform } from './merchants.ts'

const CJK = /[\u4e00-\u9fff]/

export function parseFilename(filename: string): FilenameHint {
  const base = filename.replace(/\.pdf$/i, '').trim()

  const platform: Platform | null = filenamePlatform(filename)

  let expenseType: ExpenseType | null = null
  if (/退款|refund/i.test(base)) {
    expenseType = 'refund'
  } else if (/流订阅/.test(base)) {
    expenseType = 'subscription'
  } else if (/订阅|subscription/i.test(base)) {
    expenseType = 'subscription'
  } else if (/流量|usage|overage|token/i.test(base)) {
    expenseType = 'usage'
  }

  let amount: number | null = null
  const amountMatch = base.match(/_(\$?\d+(?:\.\d{1,2})?)\s*$/)
  // Date-stamped filenames such as `_20261008` are not amount hints.
  if (amountMatch && !/^\d{8}$/.test(amountMatch[1])) {
    amount = Number(amountMatch[1].replace('$', ''))
  }

  const prefix = (base.split('_')[0] ?? '').trim()
  const nameHint = CJK.test(prefix) && !/发票|账单|费用|订阅|流量|退款/.test(prefix) ? prefix : null

  return { platform, expenseType, amount, nameHint }
}
