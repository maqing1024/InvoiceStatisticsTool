import type { ExpenseType, Platform } from '../domain/types.ts'

export type Merchant = {
  id: Exclude<Platform, 'unknown'>
  fingerprints: RegExp[]
  filenameHints: RegExp[]
  merchantEmailHosts: string[]
  products: string[]
}

export const MERCHANTS: Merchant[] = [
  {
    id: 'chatgpt',
    fingerprints: [/\bchatgpt\b/i, /\bopenai\b/i],
    filenameHints: [/chatgpt/i, /openai/i, /(^|[^a-z])gpt([^a-z]|$)/i],
    merchantEmailHosts: ['openai.com'],
    products: ['ChatGPT Plus', 'ChatGPT Pro', 'ChatGPT Team', 'ChatGPT Business', 'ChatGPT Enterprise'],
  },
  {
    id: 'cursor',
    fingerprints: [/\bcursor\b/i, /anysphere/i],
    filenameHints: [/cursor/i],
    merchantEmailHosts: ['cursor.com', 'anysphere.com'],
    products: ['Cursor Pro', 'Cursor Business', 'Cursor Token Usage', 'Cursor usage'],
  },
  {
    id: 'claude',
    fingerprints: [/\banthropic\b/i, /\bclaude\b/i],
    filenameHints: [/claude/i, /cladue/i, /anthropic/i],
    merchantEmailHosts: ['anthropic.com'],
    products: ['Claude Pro', 'Claude Team', 'Claude Max'],
  },
  {
    id: 'midjourney',
    fingerprints: [/\bmidjourney\b/i],
    filenameHints: [/midjourney/i],
    merchantEmailHosts: ['midjourney.com'],
    products: ['Midjourney Standard', 'Midjourney Pro', 'Midjourney Basic', 'Midjourney Mega', 'Midjourney'],
  },
]

export const PLATFORM_SELECT_IDS: Platform[] = [...MERCHANTS.map((merchant) => merchant.id), 'unknown']

const MERCHANT_EMAIL_RE = new RegExp(
  `@(${['stripe.com', ...MERCHANTS.flatMap((merchant) => merchant.merchantEmailHosts)].map(escapeRegExp).join('|')})$`,
  'i',
)

export function isMerchantEmail(email: string): boolean {
  return MERCHANT_EMAIL_RE.test(email)
}

export function identifyPlatform(fullText: string, filenamePlatform: Platform | null): Platform {
  const hits = MERCHANTS.filter((merchant) => merchant.fingerprints.some((pattern) => pattern.test(fullText)))
  if (hits.length === 1) return hits[0].id
  if (hits.length > 1) {
    const byProduct = hits.find((merchant) => merchant.products.some((name) => hasProductName(fullText, name)))
    if (byProduct) return byProduct.id
  }
  return filenamePlatform ?? 'unknown'
}

export function catalogProduct(fullText: string, lineItems: string[], platform: Platform): string {
  const preferred = MERCHANTS.find((merchant) => merchant.id === platform)
  const catalogs = preferred ? [preferred, ...MERCHANTS.filter((merchant) => merchant !== preferred)] : MERCHANTS
  for (const merchant of catalogs) {
    for (const name of merchant.products) {
      if (hasProductName(fullText, name) || lineItems.some((line) => hasProductName(line, name))) {
        return name
      }
    }
  }
  return ''
}

export function filenamePlatform(filename: string): Platform | null {
  const base = filename.replace(/\.pdf$/i, '')
  const merchant = MERCHANTS.find((item) => item.filenameHints.some((pattern) => pattern.test(base)))
  return merchant?.id ?? null
}

export function expenseTypeFromProduct(product: string): ExpenseType | null {
  if (/usage|token|on-?demand|overage|metered|请求量|流量/i.test(product)) return 'usage'
  if (
    /cursor pro|cursor business|chatgpt plus|chatgpt pro|chatgpt team|chatgpt business|chatgpt enterprise|claude pro|claude team|claude max|midjourney|subscription|订阅/i.test(
      product,
    )
  ) {
    return 'subscription'
  }
  return null
}

function hasProductName(text: string, name: string): boolean {
  return new RegExp(escapeRegExp(name).replaceAll('\\ ', '\\s+'), 'i').test(text)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
