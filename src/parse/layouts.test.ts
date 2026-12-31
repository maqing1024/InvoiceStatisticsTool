import { describe, expect, it } from 'vitest'
import type { TextItem } from '../domain/types.ts'
import { parseInvoice } from './invoice.ts'
import { formatNotes } from './notes.ts'
import { createTranslator } from '../i18n/index.ts'
import { buildWorkbook } from '../export/excel.ts'
import { filenamePlatform } from './merchants.ts'

function item(str: string, x: number, y: number): TextItem {
  return { str, x, y, width: str.length * 5, height: 12 }
}

function parse(items: TextItem[], filename: string) {
  return parseInvoice({ items, filename, fullText: items.map((entry) => entry.str).join(' ') })
}

function apple() {
  return [
    item('From no_reply@email.apple.com', 30, 20),
    item('Apple 提供的收据', 30, 40),
    item('周二, 4 2⽉ 2025 1:53 上午', 30, 60),
    item('收据', 30, 100),
    item('2025', 30, 130), item('年', 60, 130), item('2', 75, 130), item('⽉', 85, 130), item('3', 100, 130), item('⽇', 110, 130),
    item('订单号：', 30, 150), item('APPLEDEMO001', 130, 150),
    item('Apple', 30, 170), item('账户：', 70, 170), item('customer@example.com', 130, 170),
    item('ChatGPT', 30, 200), item('$29.99', 430, 200),
    item('ChatGPT Plus（⽉度）', 30, 220),
    item('2025年3⽉3⽇续期', 30, 240),
    item('账单与付款', 30, 280),
    item('⼩', 290, 300), item('计', 310, 300), item('$29.99', 430, 300),
    item('税', 290, 320), item('$2.73', 430, 320),
    item('Mastercard •••• 1234', 290, 350), item('$32.72', 430, 350),
    item('Save 3% on your Apple purchases', 30, 900),
    item('statement credit. Subject to credit approval.', 30, 920),
  ]
}

function refund() {
  return [
    item('Refund', 30, 40),
    item('Invoice number', 30, 75), item('DEMO0008', 140, 75), item('\u0000', 190, 75), item('0001', 195, 75),
    item('Date issued', 30, 95), item('August 9, 2025', 140, 95),
    item('Cursor Anysphere, Inc.', 30, 130), item('hi@cursor.com', 30, 160),
    item('Bill to', 250, 130), item('customer@example.com', 250, 160),
    item('$10.00 refunded on August 11, 2025', 30, 210),
    item('Description Qty Unit price Tax Amount', 30, 260),
    item('Cursor Pro', 30, 285), item('Aug 9', 30, 300), item('\u0000', 65, 300), item('Sep 9, 2025', 70, 300),
    item('Subtotal $29.99', 300, 350), item('Tax - Washington \u00009.1% on $29.99\u0000 $2.73', 300, 370),
    item('Total $32.72', 300, 390), item('Amount paid $32.72', 300, 410),
    item('Refunded on August 11, 2025 $10.00', 300, 430), item('Total refunded without credit note $10.00', 300, 450),
    item('Payment history', 30, 490), item('Mastercard - 1234 August 9, 2025 $32.72', 30, 510),
    item('Refund instructions', 30, 600),
  ]
}

describe('Apple subscription receipts', () => {
  it('reads the Apple account, receipt date and tax-inclusive card payment from fragmented Chinese text', () => {
    const row = parse(apple(), '张三_ChatGPT_apple订阅发票_20250205.pdf')
    expect(row).toMatchObject({ platform: 'chatgpt', personName: '张三', expenseType: 'subscription', amount: 32.72, invoiceEmail: 'customer@example.com', invoiceNumber: 'APPLEDEMO001', date: '2025-02-03', product: 'ChatGPT Plus', period: '2025-02-03~2025-03-03', taxRate: '', warnings: [] })
  })

  it('can use subtotal plus explicit tax when the payment amount is absent', () => {
    const items = apple().filter((entry) => entry.y !== 350)
    expect(parse(items, '张三_ChatGPT.pdf').amount).toBe(32.72)
  })

  it('does not mistake the product price or subtotal for the paid total', () => {
    const items = apple().filter((entry) => entry.y !== 350 && entry.y !== 320)
    const row = parse(items, '张三_ChatGPT.pdf')
    expect(row.amount).toBeNull()
    expect(row.warnings).toContain('missing_amount')
  })
})

describe('Claude cross-year subscriptions', () => {
  it('uses the invoice merchant and date rather than the misspelled or date-stamped filename', () => {
    const row = parse([
      item('Invoice number CLAUDEDEMO-0001', 30, 30), item('Date of issue December 18, 2025', 30, 50),
      item('Anthropic, PBC', 30, 100), item('support@anthropic.com', 30, 150),
      item('Bill to', 250, 100), item('customer@example.com', 250, 150),
      item('Description Qty Unit price Tax Amount', 30, 250), item('Claude Pro', 30, 275),
      item('Dec 18, 2025–Jan 18, 2026', 30, 295), item('Subtotal $29.99', 300, 330),
      item('Total excluding tax $29.99', 300, 350), item('Tax - Washington (9.1% on $29.99) $2.73', 300, 370),
      item('Total $32.72', 300, 390), item('Amount due $32.72 USD', 300, 410),
    ], '张三_cladue订阅_20251219.pdf')
    expect(row).toMatchObject({ platform: 'claude', expenseType: 'subscription', amount: 32.72, date: '2025-12-18', period: 'Dec 18, 2025–Jan 18, 2026', invoiceEmail: 'customer@example.com', warnings: [] })
    expect(formatNotes(row, createTranslator('zh'))).toContain('2025-12-18~2026-01-18')
    expect(filenamePlatform('张三_cladue订阅.pdf')).toBe('claude')
  })
})

describe('refund receipts', () => {
  it('uses the actual partial refund as a negative expense and preserves a split invoice number', () => {
    const row = parse(refund(), '张三_cursor_退款账单.pdf')
    expect(row).toMatchObject({ expenseType: 'refund', amount: -10, date: '2025-08-11', platform: 'cursor', invoiceNumber: 'DEMO0008-0001', invoiceEmail: 'customer@example.com', warnings: [] })
    expect(formatNotes(row, createTranslator('zh'))).toContain('2025-08-09~2025-09-09')
  })

  it('does not substitute the original payment when the actual refund is missing', () => {
    const items = refund().filter((entry) => entry.y !== 210 && entry.y !== 430 && entry.y !== 450)
    const row = parse(items, '张三_cursor_退款账单.pdf')
    expect(row.expenseType).toBe('refund')
    expect(row.amount).toBeNull()
    expect(row.date).toBe('2025-08-09')
    expect(row.warnings).toContain('missing_amount')
  })

  it('can read the refunded banner when summary rows are absent', () => {
    expect(parse(refund().filter((entry) => entry.y !== 430 && entry.y !== 450), 'refund.pdf').amount).toBe(-10)
  })

  it('does not treat a refund policy as an issued refund', () => {
    const items = refund().filter((entry) => !/refund/i.test(entry.str))
    items.push(item('Date of issue August 9, 2025', 30, 25), item('Refund policy: contact support within 30 days.', 30, 650))
    expect(parse(items, '张三_cursor.pdf')).toMatchObject({ amount: 32.72, expenseType: 'subscription' })
  })

  it('deducts refunds in exported detail and summary totals', () => {
    const charge = parse(apple(), '张三_ChatGPT.pdf')
    const returned = parse(refund(), '张三_cursor.pdf')
    const wb = buildWorkbook([charge, returned], createTranslator('zh'))
    expect(wb.Sheets['费用明细'].G6.v).toBe(-10)
    expect(wb.Sheets['费用明细'].C6.v).toBe('退款')
    expect(wb.Sheets['费用明细'].B3.v).toBe(22.72)
    expect(wb.Sheets['费用明细'].G7.v).toBe(22.72)
    expect(wb.Sheets['汇总统计'].A5.v).toBe(22.72)
  })
})
