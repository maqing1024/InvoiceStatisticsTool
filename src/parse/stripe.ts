import type { TextItem } from "../domain/types.ts";
import { isMerchantEmail } from "./merchants.ts";

const EMAIL_RE = /[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/gi;

const MONTHS: Record<string, string> = {
  january: "01",
  february: "02",
  march: "03",
  april: "04",
  may: "05",
  june: "06",
  july: "07",
  august: "08",
  september: "09",
  october: "10",
  november: "11",
  december: "12",
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

export type Line = {
  y: number;
  text: string;
  items: TextItem[];
};

export function groupLines(items: TextItem[], yTol = 5): Line[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { y: number; items: TextItem[] }[] = [];

  for (const item of sorted) {
    if (!item.str.trim()) continue;
    const line = lines.find((entry) => Math.abs(entry.y - item.y) <= yTol);
    if (line) {
      line.items.push(item);
      line.y = (line.y * (line.items.length - 1) + item.y) / line.items.length;
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  return lines.map((line) => {
    const ordered = [...line.items].sort((a, b) => a.x - b.x);
    return {
      y: line.y,
      items: ordered,
      text: ordered
        .map((item) => item.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    };
  });
}

export function extractBillToEmail(items: TextItem[]): string {
  const billTo = items.find((item) => /bill\s*to/i.test(item.str));
  if (!billTo) return "";

  const stopY = findBillToStopY(items, billTo);
  const region = items.filter((item) => item.x >= billTo.x - 12 && item.y >= billTo.y - 4 && item.y < stopY);
  const joined = region
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((item) => item.str)
    .join(" ");

  const emails = [...joined.matchAll(EMAIL_RE)].map((match) => match[0]).filter((email) => !isMerchantEmail(email));

  return emails[0] ?? "";
}

function findBillToStopY(items: TextItem[], billTo: TextItem): number {
  const stop = items.filter((item) => {
    if (item.y <= billTo.y + 10) return false;
    const text = item.str.trim();
    return /^(description|qty|pay online)$/i.test(text) || /usd due/i.test(text) || /\$[\d,]+\.\d{2}\s+USD due/i.test(text);
  });
  if (stop.length === 0) return billTo.y + 260;
  return Math.min(...stop.map((item) => item.y));
}

export function parseEnglishDate(raw: string): string {
  const monthDay = raw.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2}),?\s+(\d{4})\b/i,
  );
  if (monthDay) {
    const month = MONTHS[monthDay[1].toLowerCase()];
    if (month) {
      return `${monthDay[3]}-${month}-${monthDay[2].padStart(2, "0")}`;
    }
  }
  const iso = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  return iso ? iso[1] : "";
}

const DATE_AFTER_LABEL = /([A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})/i;

export function extractInvoiceDate(items: TextItem[], fullText: string): string {
  return (
    extractLabeledDate(items, fullText, /refunded on/i, /refunded on/i) ||
    extractLabeledDate(items, fullText, /date\s*paid/i, /Date\s*paid/i) ||
    extractLabeledDate(items, fullText, /date of issue/i, /Date of issue/i) ||
    extractLabeledDate(items, fullText, /date issued/i, /Date issued/i) ||
    extractLabeledDate(items, fullText, /invoice\s*date/i, /Invoice\s*date/i)
  );
}

function extractLabeledDate(items: TextItem[], fullText: string, itemLabel: RegExp, textLabel: RegExp): string {
  const label = items.find((item) => itemLabel.test(item.str));
  if (label) {
    const beside = dateBesideOrBelow(items, label, itemLabel);
    if (beside) return beside;
  }

  const matched = fullText.match(new RegExp(`${textLabel.source}\\s+${DATE_AFTER_LABEL.source}`, "i"));
  return matched ? parseEnglishDate(matched[1]) : "";
}

function dateBesideOrBelow(items: TextItem[], label: TextItem, pattern: RegExp): string {
  const inline = parseEnglishDate(label.str.replace(pattern, " "));
  if (inline) return inline;

  const sameLine = items.filter((item) => item !== label && Math.abs(item.y - label.y) <= 8 && item.x >= label.x - 4).sort((a, b) => a.x - b.x);
  const fromSame = parseEnglishDate(sameLine.map((item) => item.str).join(" "));
  if (fromSame) return fromSame;

  const below = items
    .filter((item) => item.y > label.y + 4 && item.y <= label.y + 40 && Math.abs(item.x - label.x) <= 100)
    .sort((a, b) => Math.abs(a.x - label.x) - Math.abs(b.x - label.x) || a.y - b.y);
  for (const item of below) {
    const parsed = parseEnglishDate(item.str);
    if (parsed) return parsed;
  }
  return "";
}

export function extractInvoiceNumber(items: TextItem[], fullText: string): string {
  const label = items.find((item) => /invoice number|invoice reference/i.test(item.str));
  if (label) {
    const sameLine = items.filter((item) => Math.abs(item.y - label.y) <= 5 && item.x >= label.x)
      .sort((a, b) => a.x - b.x).map((item) => item.str).join(" ");
    const inline = sameLine.replace(/invoice number|invoice reference/i, "").replace(/\s*[\u0000–—-]\s*/g, "-").trim();
    const inlineMatch = inline.match(/^([A-Z0-9][A-Z0-9\-]{3,})/i);
    if (inlineMatch) return inlineMatch[1].toUpperCase();
    const nearby = items.filter((item) => Math.abs(item.y - label.y) <= 8 && item.x > label.x).sort((a, b) => a.x - b.x);
    for (const item of nearby) {
      const token = item.str.trim();
      if (/^[A-Z0-9][A-Z0-9\-]{3,}$/i.test(token)) return token.toUpperCase();
    }
  }

  const matched = fullText.match(/Invoice (?:number|reference)\s*:?\s*([A-Z0-9][A-Z0-9\-]{3,})/i);
  return matched ? matched[1].toUpperCase() : "";
}

function parseMoney(raw: string): number | null {
  const wrappedNegative = /\(.*\)/.test(raw);
  const match = raw.replace(/,/g, "").match(/-?\$?\s*(\d+\.\d{2})/);
  if (!match) return null;
  const value = Number(match[1]);
  if (Number.isNaN(value)) return null;
  if (wrappedNegative || /-\s*\$?/.test(raw) || raw.trim().startsWith("-")) return -value;
  return value;
}

export function extractTotal(lines: Line[], fullText: string): number | null {
  for (const line of [...lines].reverse()) {
    if (/\bsubtotal\b|\btotal excluding tax\b|\btotal refunded\b/i.test(line.text)) continue;
    const total = line.text.match(/\btotal\b[^0-9\-]*(-?\$?\s*[\d,]+\.\d{2}|\([\d,]+\.\d{2}\))/i);
    if (total) return parseMoney(total[1]);
  }
  for (const line of [...lines].reverse()) {
    const due = line.text.match(/amount due[^0-9\-]*(-?\$?\s*[\d,]+\.\d{2}|\([\d,]+\.\d{2}\))/i);
    if (due) return parseMoney(due[1]);
  }
  const banner = fullText.match(/(-?\$?\s*[\d,]+\.\d{2})\s+USD due/i);
  return banner ? parseMoney(banner[1]) : null;
}

export function isRefundDocument(lines: Line[]): boolean {
  return lines.some((line) => /^(?:refund|credit note)$/i.test(line.text) || /\brefunded on\b|\btotal refunded\b/i.test(line.text));
}

export function extractRefundAmount(lines: Line[], fullText: string): number | null {
  // A refund may be partial: never use the original Total or Amount paid.
  for (const pattern of [/^total refunded\b/i, /^refunded on\b/i]) {
    for (const line of [...lines].reverse()) {
      if (!pattern.test(line.text)) continue;
      const matches = [...line.text.matchAll(/(?:-?\$\s*[\d,]+\.\d{2})/g)];
      const value = matches.length ? parseMoney(matches[matches.length - 1][0]) : null;
      if (value !== null) return -Math.abs(value);
    }
  }
  const banner = fullText.match(/(-?\$\s*[\d,]+\.\d{2})\s+refunded on\b/i);
  const value = banner ? parseMoney(banner[1]) : null;
  return value === null ? null : -Math.abs(value);
}

export function extractLineItems(lines: Line[]): string[] {
  const start = lines.findIndex((line) => /^description\b/i.test(line.text) || /\bdescription\b.*\bqty\b/i.test(line.text));
  if (start < 0) return [];
  const end = lines.findIndex((line, index) => index > start && /\bsubtotal\b/i.test(line.text));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .map((line) => line.text)
    .filter(Boolean);
}

export function extractPeriod(fullText: string, lineItems: string[]): string {
  const source = `${lineItems.join(" ")}\n${fullText}`.replaceAll("\u0000", "-");
  const fullYears = source.match(/([A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s*\d{4}\s*[–—-]\s*[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s*\d{4})/i);
  if (fullYears) return fullYears[1].replace(/\s+/g, " ");
  const labeled = source.match(/billing period\s*:?\s*([A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s*\d{4}\s*[–—-]\s*[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s*\d{4})/i);
  if (labeled) return labeled[1].replace(/\s+/g, " ");
  const matched = source.match(/([A-Z][a-z]{2,8}\.?\s+\d{1,2}\s*[–—-]\s*[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s*\d{4})/);
  return matched ? matched[1].replace(/\s+/g, " ") : "";
}

export function extractTaxRate(fullText: string): string {
  const named = fullText.match(/\b(?:tax|vat|gst)\s*\(([^)]+)\)/i);
  if (named) return named[1].trim();
  const vat = fullText.match(/\b(?:vat|gst|tax)\b[^\d%]{0,80}(\d+(?:\.\d+)?%)/i);
  return vat ? vat[1] : "";
}

export function extractHasCredit(fullText: string, lineItems: string[]): boolean {
  const blob = `${fullText}\n${lineItems.join("\n")}`;
  return /\b(coupon|discount|promo|customer balance|credit applied|抵扣)\b/i.test(blob);
}
