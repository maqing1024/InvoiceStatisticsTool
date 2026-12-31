import type { Line } from './stripe.ts'

function chineseDate(text: string): string {
  const match = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
  return match ? `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` : ''
}

function dollars(text: string): number | null {
  const matches = [...text.matchAll(/(?:US\$|\$)\s*(-?[\d,]+\.\d{2})/g)]
  return matches.length ? Number(matches[matches.length - 1][1].replaceAll(',', '')) : null
}

export function parseAppleReceipt(lines: Line[], fullText: string) {
  if (!/\bApple\b/i.test(fullText) || !/收据|收據|\breceipt\b/i.test(fullText) ||
    !/Apple\s*(?:账户|帐户|帳戶|账号|Account|ID)/i.test(fullText)) return null

  const dateLine = lines.find((line) => /^\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日\s*$/.test(line.text))
  const date = dateLine ? chineseDate(dateLine.text) : ''
  const invoiceEmail = fullText.match(/Apple\s*(?:账户|帐户|帳戶|账号|Account|ID)\s*[:：]?\s*([A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,})/i)?.[1] ?? ''
  const invoiceNumber = fullText.match(/(?:订单号|訂單編號|Order\s+(?:ID|Number))\s*[:：]?\s*([A-Z0-9-]+)/i)?.[1] ?? ''
  const renewal = lines.find((line) => /续期|續期/.test(line.text))
  const end = renewal ? chineseDate(renewal.text) : ''

  let amount: number | null = null
  for (const line of lines) {
    if (/Mastercard|\bVisa\b|American Express|\bAmex\b|PayPal|Apple Pay|付款方式|支付方式/i.test(line.text)) {
      const paid = dollars(line.text)
      if (paid !== null) amount = paid
    }
  }
  if (amount === null) {
    const total = lines.find((line) => /^(?:总计|總計|合计|合計|Total)\s*[:：]?\s*(?:US\$|\$)/i.test(line.text))
    if (total) amount = dollars(total.text)
  }
  if (amount === null) {
    const subtotal = lines.find((line) => /^小\s*计|^小\s*計|^Subtotal\b/i.test(line.text))
    const tax = lines.find((line) => /^税\s|^稅\s|^Tax\s/i.test(line.text))
    const net = subtotal ? dollars(subtotal.text) : null
    const taxAmount = tax ? dollars(tax.text) : null
    if (net !== null && taxAmount !== null) amount = Math.round((net + taxAmount) * 100) / 100
  }

  return { date, invoiceEmail, invoiceNumber, amount, period: date && end ? `${date}~${end}` : '' }
}
