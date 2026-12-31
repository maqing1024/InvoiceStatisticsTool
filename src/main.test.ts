// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { errorRow } from './parse/invoice.ts'
import { loadInvoices, saveInvoices } from './storage/invoices.ts'

const { extract, exportExcel } = vi.hoisted(() => ({ extract: vi.fn(), exportExcel: vi.fn() }))
vi.mock('./pdf/extract.ts', () => ({ extractPdfText: extract }))
vi.mock('./export/excel.ts', () => ({ exportExcel }))

const extracted = { items: [], fullText: 'OpenAI Invoice number DEMO-001 Date of issue October 1, 2026 $20.00 USD due October 1, 2026 Total $20.00' }

async function openPage() {
  vi.resetModules()
  document.body.innerHTML = '<div id="app"></div>'
  await import('./main.ts')
}

function importFiles(names: string[], contents = names) {
  const input = document.querySelector<HTMLInputElement>('#file-input')!
  const files = names.map((name, index) => {
    const bytes = new TextEncoder().encode(contents[index])
    const file = new File([bytes], name, { type: 'application/pdf' })
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.slice().buffer })
    return file
  })
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function edit(field: string, value: string, event = 'input') {
  const input = document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[data-field="${field}"]`)!
  input.value = value
  input.dispatchEvent(new Event(event, { bubbles: true }))
}

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
  localStorage.clear()
  extract.mockReset().mockResolvedValue(extracted)
  exportExcel.mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('automatic invoice saving', () => {
  it('saves imported data and each edit before blur, and restores it after reopening the page', async () => {
    await openPage()
    importFiles(['张三_ChatGPT.pdf'])
    await vi.waitFor(() => expect(loadInvoices().rows).toHaveLength(1))
    edit('personName', '手动姓名')
    edit('invoiceEmail', 'edited@example.com')
    edit('date', '2026-09-10')
    edit('amount', '31.25')
    edit('notes', '保留人工备注')
    edit('invoiceNumber', 'EDITED-123')
    edit('platform', 'claude', 'change')
    edit('expenseType', 'refund', 'change')
    const saved = loadInvoices().rows[0]
    expect(saved).toMatchObject({ personName: '手动姓名', invoiceEmail: 'edited@example.com', date: '2026-09-10', amount: 31.25, notesOverride: '保留人工备注', invoiceNumber: 'EDITED-123', platform: 'claude', expenseType: 'refund' })
    await openPage()
    expect(extract).toHaveBeenCalledTimes(1)
    for (const [field, value] of Object.entries({ personName: '手动姓名', invoiceEmail: 'edited@example.com', date: '2026-09-10', amount: '31.25', notes: '保留人工备注', invoiceNumber: 'EDITED-123', platform: 'claude', expenseType: 'refund' })) {
      expect(document.querySelector<HTMLInputElement>(`[data-field="${field}"]`)!.value).toBe(value)
    }
    document.querySelector<HTMLButtonElement>('[data-action="export"]')!.click()
    await vi.waitFor(() => expect(exportExcel).toHaveBeenCalled())
    expect(exportExcel.mock.calls[0][0][0]).toMatchObject(saved)
  })

  it('keeps intentionally empty names and remarks on restoration instead of reapplying defaults', async () => {
    const row = { ...errorRow('张三_cursor.pdf', 'error'), personName: '', invoiceEmail: 'one@example.com', notesOverride: '', amount: 0 }
    saveInvoices([row])
    localStorage.setItem('invoice-tool-email-names', '{"one@example.com":"李四"}')
    await openPage()
    expect(document.querySelector<HTMLInputElement>('[data-field="personName"]')!.value).toBe('')
    expect(document.querySelector<HTMLTextAreaElement>('[data-field="notes"]')!.value).toBe('')
    expect(document.querySelector<HTMLInputElement>('[data-field="amount"]')!.value).toBe('0.00')
    expect(extract).not.toHaveBeenCalled()
  })

  it('saves each completed file even while the next file is still parsing', async () => {
    let finish: (value: typeof extracted) => void = () => {}
    extract.mockResolvedValueOnce(extracted).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    await openPage()
    importFiles(['张三_ChatGPT.pdf', '李四_ChatGPT.pdf'])
    await vi.waitFor(() => expect(extract).toHaveBeenCalledTimes(2))
    expect(loadInvoices().rows).toHaveLength(1)
    finish({ ...extracted, fullText: extracted.fullText.replace('DEMO-001', 'DEMO-002') })
    await vi.waitFor(() => expect(loadInvoices().rows).toHaveLength(2))
  })

  it('persists removals and clearing so deleted records do not reappear', async () => {
    saveInvoices([errorRow('张三_cursor.pdf', 'error'), errorRow('李四_cursor.pdf', 'error')])
    await openPage()
    document.querySelector<HTMLButtonElement>('[data-action="delete"]')!.click()
    await openPage()
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(document.querySelector('.source')!.textContent).toBe('李四_cursor.pdf')
    document.querySelector<HTMLButtonElement>('[data-action="clear"]')!.click()
    await openPage()
    expect(document.querySelector('tbody')).toBeNull()
    expect(document.querySelector<HTMLButtonElement>('[data-action="export"]')!.disabled).toBe(true)
    expect(localStorage.getItem('invoice-tool-invoices')).toBeNull()
  })

  it('keeps editing usable and shows a warning when saving fails, then clears the warning on recovery', async () => {
    saveInvoices([errorRow('张三_cursor.pdf', 'error')])
    await openPage()
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    edit('personName', '修改后姓名', 'change')
    expect(document.querySelector<HTMLInputElement>('[data-field="personName"]')!.value).toBe('修改后姓名')
    expect(document.querySelector<HTMLElement>('#storage-error')!.hidden).toBe(false)
    write.mockRestore()
    edit('notes', '恢复保存')
    expect(document.querySelector<HTMLElement>('#storage-error')!.hidden).toBe(true)
    expect(loadInvoices().rows[0]).toMatchObject({ personName: '修改后姓名', notesOverride: '恢复保存' })
  })

  it('still opens when browser storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked') })
    await openPage()
    expect(document.querySelector('h1')!.textContent).toBe('AI 工具费用统计')
    expect(document.querySelector<HTMLElement>('#storage-error')!.hidden).toBe(false)
  })
})

describe('duplicate imports', () => {
  it('skips duplicates within one batch and lists the skipped files', async () => {
    await openPage()
    importFiles(['张三_ChatGPT.pdf', '张三_ChatGPT.pdf', '改名_ChatGPT.pdf'])
    await vi.waitFor(() => expect(document.querySelector('#duplicate-notice')?.textContent).toContain('已跳过 2 张重复账单'))
    expect(loadInvoices().rows).toHaveLength(1)
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(document.querySelector('#duplicate-notice')!.textContent).toContain('改名_ChatGPT.pdf')
    expect(document.querySelector('.toolbar .meta')!.textContent).toContain('20.00 USD')
  })

  it('keeps manual edits and immutable invoice identity after reopening, even for a different PDF copy', async () => {
    await openPage()
    importFiles(['张三_ChatGPT.pdf'])
    await vi.waitFor(() => expect(loadInvoices().rows).toHaveLength(1))
    edit('invoiceNumber', 'MANUALLY-EDITED')
    edit('personName', '人工姓名')
    edit('amount', '25.50')
    edit('notes', '人工备注')
    edit('expenseType', 'refund', 'change')
    const saved = loadInvoices().rows[0]
    await openPage()
    importFiles(['重新下载_ChatGPT.pdf'])
    await vi.waitFor(() => expect(document.querySelector('#duplicate-notice')).not.toBeNull())
    expect(loadInvoices().rows).toEqual([saved])
    expect(document.querySelector<HTMLInputElement>('[data-field="personName"]')!.value).toBe('人工姓名')
  })

  it('keeps a payment and its refund separate while skipping copies of each', async () => {
    const refund = { items: [], fullText: 'OpenAI Invoice number DEMO-001 Date issued October 1, 2026 $5.00 refunded on October 2, 2026' }
    extract.mockReset().mockResolvedValueOnce(extracted).mockResolvedValueOnce(refund).mockResolvedValueOnce(extracted).mockResolvedValueOnce(refund)
    await openPage()
    importFiles(['张三_ChatGPT.pdf', '张三_ChatGPT_退款.pdf', '付款副本.pdf', '退款副本.pdf'])
    await vi.waitFor(() => expect(document.querySelector('#duplicate-notice')?.textContent).toContain('已跳过 2 张重复账单'))
    const rows = loadInvoices().rows
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.amount)).toEqual([20, -5])
    document.querySelector<HTMLButtonElement>('[data-action="export"]')!.click()
    await vi.waitFor(() => expect(exportExcel).toHaveBeenCalled())
    expect(exportExcel.mock.calls[0][0]).toHaveLength(2)
    expect(document.querySelector('.toolbar .meta')!.textContent).toContain('15.00 USD')
  })

  it('detects duplicates against older saved records and allows importing again after removal', async () => {
    saveInvoices([{ ...errorRow('张三_ChatGPT.pdf', 'old'), invoiceNumber: 'DEMO-001', date: '2026-10-01', amount: 20 }])
    await openPage()
    importFiles(['副本_ChatGPT.pdf'])
    await vi.waitFor(() => expect(document.querySelector('#duplicate-notice')).not.toBeNull())
    expect(loadInvoices().rows).toHaveLength(1)
    document.querySelector<HTMLButtonElement>('[data-action="delete"]')!.click()
    importFiles(['副本_ChatGPT.pdf'])
    await vi.waitFor(() => expect(loadInvoices().rows).toHaveLength(1))
    expect(loadInvoices().rows[0].sourceFile).toBe('副本_ChatGPT.pdf')
    expect(document.querySelector('#duplicate-notice')).toBeNull()
  })

  it('recognizes renamed files without invoice numbers using content, but accepts different files with the same name', async () => {
    extract.mockReset().mockResolvedValue({ items: [], fullText: '' })
    await openPage()
    importFiles(['扫描件.pdf', '改名扫描件.pdf', '扫描件.pdf'], ['identical bytes', 'identical bytes', 'different bytes'])
    await vi.waitFor(() => expect(extract).toHaveBeenCalledTimes(3))
    await vi.waitFor(() => expect(loadInvoices().rows).toHaveLength(2))
    expect(document.querySelector('#duplicate-notice')!.textContent).toContain('已跳过 1 张重复账单')
  })
})
