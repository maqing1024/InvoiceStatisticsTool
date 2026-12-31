import type { ExpenseType, InvoiceRow, Platform, TextItem, WarningCode } from "../domain/types.ts";
import { parseFilename } from "./filename.ts";
import { catalogProduct, expenseTypeFromProduct, identifyPlatform, isMerchantEmail } from "./merchants.ts";
import { parseAppleReceipt } from "./apple.ts";
import {
  extractBillToEmail,
  extractHasCredit,
  extractInvoiceNumber,
  extractInvoiceDate,
  extractLineItems,
  extractPeriod,
  extractTaxRate,
  extractTotal,
  extractRefundAmount,
  isRefundDocument,
  groupLines,
  parseEnglishDate,
} from "./stripe.ts";

export { extractBillToEmail, isMerchantEmail, parseEnglishDate };

const USAGE_PRODUCT = /usage|token|on-?demand|overage|metered|请求量|流量/i;
const SUB_PRODUCT =
  /cursor pro|cursor business|chatgpt plus|chatgpt pro|chatgpt team|chatgpt business|chatgpt enterprise|claude pro|claude team|claude max|midjourney|subscription|订阅/i;

function extractProduct(fullText: string, lineItems: string[], platform: Platform): string {
  const fromCatalog = catalogProduct(fullText, lineItems, platform);
  if (fromCatalog) return fromCatalog;
  const candidate = lineItems.find((text) => SUB_PRODUCT.test(text) || USAGE_PRODUCT.test(text) || /\bpremium\b/i.test(text));
  return candidate?.replace(/\s*\([^)]*\)\s*$/, "").trim() ?? "";
}

export function detectPlatform(fullText: string, filenamePlatform: Platform | null): Platform {
  return identifyPlatform(fullText, filenamePlatform);
}

export function detectExpenseType(input: {
  fullText: string;
  product: string;
  amount: number | null;
  filenameType: ExpenseType | null;
}): ExpenseType {
  const { fullText, product, amount, filenameType } = input;
  const text = fullText.toLowerCase();

  if (amount !== null && amount < 0) return "refund";
  if (/\brefunded on\b|\btotal refunded\b|\bcredit note\b|\bcredited\b/.test(text)) return "refund";

  const fromProduct = expenseTypeFromProduct(product);
  const usageProduct = USAGE_PRODUCT.test(product);
  const subProduct = SUB_PRODUCT.test(product);
  if (fromProduct && !(usageProduct && subProduct)) return fromProduct;
  if (usageProduct && !subProduct) return "usage";
  if (subProduct && !usageProduct) return "subscription";
  if (filenameType && filenameType !== "unknown") return filenameType;
  if (fromProduct) return fromProduct;
  if (usageProduct) return "usage";
  if (subProduct) return "subscription";
  return "unknown";
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `row-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function parseInvoice(input: { items: TextItem[]; fullText: string; filename: string }): InvoiceRow {
  input = {
    ...input,
    items: input.items.map((item) => ({ ...item, str: item.str.normalize("NFKC") })),
    fullText: input.fullText.normalize("NFKC"),
  };
  const filename = parseFilename(input.filename);
  const compact = input.fullText.replace(/\s+/g, " ").trim();
  const warnings: WarningCode[] = [];

  if (compact.length < 20) {
    return {
      id: newId(),
      sourceFile: input.filename,
      date: "",
      platform: filename.platform ?? "unknown",
      expenseType: filename.expenseType ?? "unknown",
      personName: filename.nameHint ?? "",
      invoiceEmail: "",
      status: "paid",
      amount: null,
      currency: "USD",
      invoiceNumber: "",
      product: "",
      period: "",
      hasCredit: false,
      taxRate: "",
      notesOverride: null,
      nameHint: filename.nameHint,
      filenameAmount: filename.amount,
      warnings: ["no_text"],
      error: null,
    };
  }

  const lines = groupLines(input.items);
  const apple = parseAppleReceipt(lines, compact);
  const refundAmount = extractRefundAmount(lines, compact);
  const refund = refundAmount !== null || isRefundDocument(lines);
  const invoiceEmail = apple ? apple.invoiceEmail : extractBillToEmail(input.items);
  const date = apple ? apple.date : extractInvoiceDate(input.items, compact);
  const invoiceNumber = apple ? apple.invoiceNumber : extractInvoiceNumber(input.items, compact);
  const total = apple ? apple.amount : extractTotal(lines, compact);
  const amount = refund ? refundAmount ?? (total !== null && total < 0 ? total : null) : total;
  const lineItems = extractLineItems(lines);
  const platform = detectPlatform(compact, filename.platform);
  const product = extractProduct(compact, lineItems, platform);
  const period = apple ? apple.period : extractPeriod(compact, lineItems);
  const taxRate = apple ? "" : extractTaxRate(compact);
  const hasCredit = extractHasCredit(compact, lineItems);
  const expenseType = refund ? "refund" : detectExpenseType({
    fullText: compact,
    product,
    amount,
    filenameType: filename.expenseType,
  });

  if (!invoiceEmail) warnings.push("missing_email");
  if (!date) warnings.push("missing_date");
  if (amount === null) warnings.push("missing_amount");
  if (platform === "unknown") warnings.push("unknown_platform");
  if (expenseType === "unknown") warnings.push("unknown_type");
  if (filename.amount !== null && amount !== null && Math.abs(filename.amount - Math.abs(amount)) > 0.009) {
    warnings.push("amount_mismatch");
  }

  return {
    id: newId(),
    sourceFile: input.filename,
    date,
    platform,
    expenseType,
    personName: filename.nameHint ?? "",
    invoiceEmail,
    status: "paid",
    amount,
    currency: "USD",
    invoiceNumber,
    product,
    period,
    hasCredit,
    taxRate,
    notesOverride: null,
    nameHint: filename.nameHint,
    filenameAmount: filename.amount,
    warnings,
    error: null,
  };
}

export function errorRow(filename: string, message: string): InvoiceRow {
  const hint = parseFilename(filename);
  return {
    id: newId(),
    sourceFile: filename,
    date: "",
    platform: hint.platform ?? "unknown",
    expenseType: hint.expenseType ?? "unknown",
    personName: hint.nameHint ?? "",
    invoiceEmail: "",
    status: "paid",
    amount: null,
    currency: "USD",
    invoiceNumber: "",
    product: "",
    period: "",
    hasCredit: false,
    taxRate: "",
    notesOverride: null,
    nameHint: hint.nameHint,
    filenameAmount: hint.amount,
    warnings: ["parse_error"],
    error: message,
  };
}
