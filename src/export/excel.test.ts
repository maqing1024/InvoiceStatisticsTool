import { describe, expect, it } from 'vitest'
import { createTranslator } from '../i18n/index.ts'
import type { InvoiceRow } from '../domain/types.ts'
import { aggregateBy, dateRange, personLabel, totalAmount } from './summary.ts'
import { buildWorkbook } from './excel.ts'

function row(partial: Partial<InvoiceRow>): InvoiceRow {
  return {
    id: '1',
    sourceFile: 'a.pdf',
    date: '2026-08-28',
    platform: 'cursor',
    expenseType: 'usage',
    personName: '张三',
    invoiceEmail: 'ada@example.com',
    status: 'paid',
    amount: 21.98,
    currency: 'USD',
    invoiceNumber: 'DEMO0004-0003',
    product: 'Cursor Token Usage',
    period: '',
    hasCredit: false,
    taxRate: '9.1%',
    notesOverride: null,
    nameHint: null,
    filenameAmount: null,
    warnings: [],
    error: null,
    ...partial,
  }
}

const t = createTranslator('zh')

describe('summary', () => {
  it('aggregates payees by amount and keeps unnamed separate', () => {
    const rows = [
      row({ amount: 21.98, personName: '张三' }),
      row({ id: '2', amount: 43.69, personName: '张三', date: '2026-08-29' }),
      row({ id: '3', amount: 21.82, personName: '', platform: 'chatgpt', expenseType: 'subscription' }),
    ]
    const people = aggregateBy(rows, (item) => personLabel(item, t))
    expect(totalAmount(rows)).toBe(87.49)
    expect(people[0]).toMatchObject({ label: '张三', count: 2, amount: 65.67 })
    expect(people[1].label).toBe('未填写')
    expect(dateRange(rows)).toEqual({ min: '2026-08-28', max: '2026-08-29' })
  })
})

describe('excel workbook', () => {
  it('matches the reference workbook sheets and detail columns, including invoice email', () => {
    const rows = [
      row({
        date: '2026-08-27',
        expenseType: 'subscription',
        personName: '李四',
        invoiceEmail: 'wen@example.com',
        amount: 65.46,
        invoiceNumber: 'DEMO0005-0005',
        product: 'Cursor Pro',
        period: 'Aug 27 - Sep 27, 2026',
        sourceFile: '李四_cursor_流订阅费用.pdf',
      }),
      row({ id: '2' }),
    ]
    const wb = buildWorkbook(rows, t)
    expect(wb.SheetNames).toEqual(['费用明细', '汇总统计'])
    const detail = wb.Sheets['费用明细']
    expect(detail.A1.v).toContain('2026-08-27 之后 AI 工具费用统计')
    expect(detail.A3.v).toBe('总金额')
    expect(detail.B3.v).toBe(87.44)
    expect(detail.B3.t).toBe('n')
    expect(detail.B3.z).toContain('US$')
    expect(detail.D3.v).toBe('支出人数')
    expect(detail.E3.v).toBe(2)
    expect(detail.F3.v).toBe('发票笔数')
    expect(detail.G3.v).toBe(2)
    expect(detail.H3.v).toBe('费用日期区间')
    expect(detail.I3.v).toBe('2026-08-27 ~ 2026-08-28')
    expect(detail.A4.v).toBe('时间')
    expect(detail.B4.v).toBe('平台')
    expect(detail.C4.v).toBe('支出类型')
    expect(detail.D4.v).toBe('支出人员名称')
    expect(detail.E4.v).toBe('发票邮箱')
    expect(detail.F4.v).toBe('支出状态')
    expect(detail.G4.v).toBe('支出金额（USD）')
    expect(detail.H4.v).toBe('备注')
    expect(detail.I4.v).toBe('来源文件')
    expect(detail.J4.v).toBe('发票号')
    expect(detail.D5.v).toBe('李四')
    expect(detail.E5.v).toBe('wen@example.com')
    expect(detail.F5.v).toBe('支付成功')
    expect(detail.G5.v).toBe(65.46)
    expect(detail.G5.z).toContain('US$')
    expect(detail.H5.v).toContain('发票 DEMO0005-0005')
    expect(detail.H5.v).toContain('2026-08-27~2026-09-27')
    expect(detail.A7.v).toBe('总金额（USD）')
    expect(detail.G7.v).toBe(87.44)
    expect(wb.Sheets['汇总统计'].A1.v).toBe('费用汇总统计')
  })

  it('counts unique nonempty payees and uses the earliest and latest nonempty dates', () => {
    const detail = buildWorkbook([
      row({ personName: ' 张三 ', date: '2026-10-01', amount: 20 }),
      row({ id: '2', personName: '张三', date: '2026-08-01', amount: -5 }),
      row({ id: '3', personName: '李四', date: '', amount: null }),
      row({ id: '4', personName: ' ', date: '2026-09-01', amount: 0 }),
    ], t).Sheets['费用明细']
    expect(detail.B3.v).toBe(15)
    expect(detail.E3.v).toBe(2)
    expect(detail.G3.v).toBe(4)
    expect(detail.I3.v).toBe('2026-08-01 ~ 2026-10-01')
    expect(detail.G9.v).toBe(detail.B3.v)
  })

  it('exports empty statistics without inventing dates or payees, including English labels', () => {
    const en = createTranslator('en')
    const wb = buildWorkbook([], en)
    const detail = wb.Sheets[en('excel.sheetDetail')]
    expect(detail.B3.v).toBe(0)
    expect(detail.D3.v).toBe('Payee count')
    expect(detail.E3.v).toBe(0)
    expect(detail.G3.v).toBe(0)
    expect(detail.I3.v).toBe('—')
  })
})
