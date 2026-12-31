import { describe, expect, it } from "vitest";
import type { TextItem } from "../domain/types.ts";
import { errorRow, extractBillToEmail, parseEnglishDate, parseInvoice } from "./invoice.ts";
import { fillEmptyPersons } from "./personMap.ts";
import { formatNotes } from "./notes.ts";
import { createTranslator } from "../i18n/index.ts";

function item(str: string, x: number, y: number): TextItem {
  return { str, x, y, width: str.length * 6, height: 12 };
}

function cursorItems(): TextItem[] {
  return [
    item("Invoice number", 50, 36),
    item("DEMO0001-0002", 160, 36),
    item("Date of issue", 400, 36),
    item("May 7, 2025", 500, 36),
    item("Cursor", 50, 120),
    item("Bill to", 320, 120),
    item("801 West End Avenue", 50, 140),
    item("TEST CUSTOMER", 320, 140),
    item("hi@cursor.com", 50, 200),
    item("finance@example.com", 320, 200),
    item("$20.00 USD due May 7, 2025", 50, 280),
    item("Description", 50, 320),
    item("Qty", 300, 320),
    item("Cursor Pro", 50, 344),
    item("May 7 – Jun 7, 2025", 50, 360),
    item("Subtotal $20.00", 400, 400),
    item("Total $20.00", 400, 420),
    item("Amount due $20.00 USD", 400, 440),
  ];
}

const cursorText = [
  "Invoice number DEMO0001-0002 Date of issue May 7, 2025",
  "Cursor 801 West End Avenue United States hi@cursor.com",
  "Bill to TEST CUSTOMER finance@example.com",
  "$20.00 USD due May 7, 2025",
  "Description Qty Cursor Pro May 7 – Jun 7, 2025",
  "Subtotal $20.00 Total $20.00 Amount due $20.00 USD",
  "Anysphere, Inc.",
].join("\n");

describe("Bill to email", () => {
  it("takes only the customer email in the Bill to column", () => {
    expect(extractBillToEmail(cursorItems())).toBe("finance@example.com");
  });

  it("does not use the first email in the whole invoice", () => {
    const first = cursorText.match(/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/i)?.[0];
    expect(first).toBe("hi@cursor.com");
    expect(extractBillToEmail(cursorItems())).not.toBe(first);
  });

  it("returns empty when Bill to is missing", () => {
    expect(extractBillToEmail([item("hi@cursor.com", 50, 40), item("user@example.com", 50, 60)])).toBe("");
  });
});

describe("parseInvoice", () => {
  it("builds one Cursor subscription row and uses the filename payee", () => {
    const row = parseInvoice({
      items: cursorItems(),
      fullText: cursorText,
      filename: "张三_cursor_订阅费用_20.pdf",
    });

    expect(row.personName).toBe("张三");
    expect(row.nameHint).toBe("张三");
    expect(row.invoiceEmail).toBe("finance@example.com");
    expect(row.date).toBe("2025-05-07");
    expect(row.platform).toBe("cursor");
    expect(row.expenseType).toBe("subscription");
    expect(row.status).toBe("paid");
    expect(row.amount).toBe(20);
    expect(row.invoiceNumber).toBe("DEMO0001-0002");
    expect(row.product).toBe("Cursor Pro");
    expect(row.warnings).toEqual([]);
  });

  it("classifies usage from the invoice product even if the filename has a Chinese name", () => {
    const items = [...cursorItems().filter((entry) => entry.str !== "Cursor Pro"), item("Cursor Token Usage", 50, 344)];
    const row = parseInvoice({
      items,
      fullText: cursorText.replace("Cursor Pro", "Cursor Token Usage"),
      filename: "张三_cursor_流量费用_21.98.pdf",
    });
    expect(row.expenseType).toBe("usage");
    expect(row.personName).toBe("张三");
    expect(row.warnings).toContain("amount_mismatch");
  });

  it("parses ChatGPT Bill to email and ignores merchant openai.com", () => {
    const items = [
      item("Invoice number INV-0002", 40, 30),
      item("Date of issue August 1, 2026", 40, 48),
      item("OpenAI", 40, 100),
      item("Bill to", 300, 100),
      item("billing@openai.com", 40, 180),
      item("hana@example.com", 300, 180),
      item("$20.00 USD due August 1, 2026", 40, 250),
      item("Description Qty", 40, 280),
      item("ChatGPT Plus", 40, 300),
      item("Total $20.00", 400, 360),
    ];
    const row = parseInvoice({
      items,
      fullText: items.map((entry) => entry.str).join(" "),
      filename: "王五_ChatGPT_订阅账单.pdf",
    });
    expect(row.platform).toBe("chatgpt");
    expect(row.expenseType).toBe("subscription");
    expect(row.invoiceEmail).toBe("hana@example.com");
    expect(row.personName).toBe("王五");
    expect(row.date).toBe("2026-08-01");
  });

  it("parses the newer ChatGPT tax invoice layout", () => {
    const items = [
      item("Invoice number DEMO0002-0001", 40, 30),
      item("Date of issue October 8, 2026", 40, 48),
      item("OpenAI OpCo, LLC", 40, 100),
      item("Bill to", 300, 100),
      item("ar@openai.com", 40, 180),
      item("customer@example.com", 300, 180),
      item("$21.82 USD due October 8, 2026", 40, 250),
      item("Description Qty Unit price Tax Amount", 40, 280),
      item("ChatGPT Plus Subscription (per seat)", 40, 300),
      item("Oct 8–Nov 8, 2026", 40, 318),
      item("Subtotal $20.00", 400, 380),
      item("Total excluding tax $20.00", 400, 400),
      item("Sales Tax - Washington (9.1% on $20.00)", 400, 420),
      item("Total $21.82", 400, 440),
      item("Amount due $21.82 USD", 400, 460),
    ];
    const row = parseInvoice({
      items,
      fullText: items.map((entry) => entry.str).join(" "),
      filename: "赵六_ChatGPT_订阅_20261008.pdf",
    });

    expect(row.platform).toBe("chatgpt");
    expect(row.expenseType).toBe("subscription");
    expect(row.invoiceEmail).toBe("customer@example.com");
    expect(row.date).toBe("2026-10-08");
    expect(row.amount).toBe(21.82);
    expect(row.product).toBe("ChatGPT Plus");
    expect(row.period).toBe("Oct 8–Nov 8, 2026");
    expect(row.taxRate).toBe("9.1%");
    expect(row.warnings).toEqual([]);
  });

  it("parses a Cursor-named X Subscription invoice", () => {
    const items = [
      item("The X Subscription", 40, 30),
      item("Invoice reference: DEMO000003", 40, 100),
      item("Bill to", 40, 180),
      item("Description", 40, 500),
      item("Premium (Oct 15, 2026 – Nov 15, 2026)", 40, 520),
      item("Billing period Oct 15, 2026 – Nov 15, 2026", 40, 380),
      item("Invoice date Oct 15, 2026", 40, 420),
      item("Total in USD $16.37", 400, 620),
    ];
    const row = parseInvoice({
      items,
      fullText: items.map((entry) => entry.str).join(" "),
      filename: "赵六_cursor_订阅费用_20261015.pdf",
    });
    expect(row.platform).toBe("cursor");
    expect(row.expenseType).toBe("subscription");
    expect(row.invoiceNumber).toBe("DEMO000003");
    expect(row.date).toBe("2026-10-15");
    expect(row.amount).toBe(16.37);
    expect(row.product).toBe("Premium");
    expect(row.period).toBe("Oct 15, 2026 – Nov 15, 2026");
  });

  it("prefers invoice product over filename usage keyword", () => {
    const row = parseInvoice({
      items: cursorItems(),
      fullText: cursorText,
      filename: "张三_cursor_流量费用_20.pdf",
    });
    expect(row.expenseType).toBe("subscription");
    expect(row.personName).toBe("张三");
  });

  it("keeps status paid even when the invoice says Amount due", () => {
    const row = parseInvoice({
      items: cursorItems(),
      fullText: cursorText,
      filename: "invoice.pdf",
    });
    expect(row.status).toBe("paid");
  });

  it("marks unknown platform and empty email when the PDF has no usable fields", () => {
    const row = parseInvoice({
      items: [item("hello world this is not an invoice text enough", 20, 20)],
      fullText: "hello world this is not an invoice text enough",
      filename: "scan.pdf",
    });
    expect(row.platform).toBe("unknown");
    expect(row.invoiceEmail).toBe("");
    expect(row.warnings).toContain("unknown_platform");
    expect(row.warnings).toContain("missing_email");
  });

  it("parses a Stripe Claude Pro invoice and ignores anthropic.com", () => {
    const items = [
      item("Invoice number ANTH-0008", 40, 30),
      item("Date of issue September 1, 2026", 40, 48),
      item("Anthropic", 40, 100),
      item("Bill to", 300, 100),
      item("support@anthropic.com", 40, 180),
      item("ada@example.com", 300, 180),
      item("$20.00 USD due September 1, 2026", 40, 250),
      item("Description Qty", 40, 280),
      item("Claude Pro", 40, 300),
      item("Sep 1 – Oct 1, 2026", 40, 318),
      item("Total $20.00", 400, 360),
    ];
    const row = parseInvoice({
      items,
      fullText: items.map((entry) => entry.str).join(" "),
      filename: "李雷_Claude_订阅费用.pdf",
    });
    expect(row.platform).toBe("claude");
    expect(row.expenseType).toBe("subscription");
    expect(row.invoiceEmail).toBe("ada@example.com");
    expect(row.personName).toBe("李雷");
    expect(row.product).toBe("Claude Pro");
    expect(row.amount).toBe(20);
  });

  it("parses a Stripe Midjourney invoice and ignores midjourney.com", () => {
    const items = [
      item("Invoice number MJ-0042", 40, 30),
      item("Date of issue July 15, 2026", 40, 48),
      item("Midjourney", 40, 100),
      item("Bill to", 300, 100),
      item("support@midjourney.com", 40, 180),
      item("bob@example.com", 300, 180),
      item("$30.00 USD due July 15, 2026", 40, 250),
      item("Description Qty", 40, 280),
      item("Midjourney Standard", 40, 300),
      item("Total $30.00", 400, 360),
    ];
    const row = parseInvoice({
      items,
      fullText: items.map((entry) => entry.str).join(" "),
      filename: "韩梅梅_Midjourney_订阅账单.pdf",
    });
    expect(row.platform).toBe("midjourney");
    expect(row.expenseType).toBe("subscription");
    expect(row.invoiceEmail).toBe("bob@example.com");
    expect(row.personName).toBe("韩梅梅");
    expect(row.product).toBe("Midjourney Standard");
    expect(row.amount).toBe(30);
  });
});

describe("filename payee priority", () => {
  it("prefers the filename over a conflicting saved email name and preserves manual edits", () => {
    const row = parseInvoice({ items: cursorItems(), fullText: cursorText, filename: "张三_cursor.pdf" });
    fillEmptyPersons([row], { "finance@example.com": "李四" });
    expect(row.personName).toBe("张三");
    row.personName = "王五";
    fillEmptyPersons([row], { "finance@example.com": "李四" });
    expect(row.personName).toBe("王五");
  });

  it("falls back to the saved email name only when the filename has no payee", () => {
    const row = parseInvoice({ items: cursorItems(), fullText: cursorText, filename: "cursor.pdf" });
    expect(row.personName).toBe("");
    fillEmptyPersons([row], { "finance@example.com": "李四" });
    expect(row.personName).toBe("李四");
  });

  it("retains the filename payee for scanned and failed PDFs", () => {
    const scanned = parseInvoice({ items: [], fullText: "", filename: "张三_cursor.pdf" });
    expect(scanned.personName).toBe("张三");
    expect(scanned.warnings).toContain("no_text");
    const failed = errorRow("李四_ChatGPT.pdf", "Invalid PDF");
    expect(failed.personName).toBe("李四");
    expect(failed.warnings).toContain("parse_error");
  });
});

describe("notes and dates", () => {
  it("formats remarks without putting the filename name into notes", () => {
    const row = parseInvoice({
      items: cursorItems(),
      fullText: `${cursorText}\nTax (0%)`,
      filename: "张三_cursor_订阅费用_20.pdf",
    });
    const notes = formatNotes(row, createTranslator("zh"));
    expect(notes).toContain("发票 DEMO0001-0002");
    expect(notes).toContain("Cursor Pro");
    expect(notes).toContain("2025-05-07~2025-06-07");
    expect(notes).not.toContain("无抵扣");
    expect(notes).not.toContain("张三");
  });

  it("parses Date of issue", () => {
    expect(parseEnglishDate("May 7, 2025")).toBe("2025-05-07");
    expect(parseEnglishDate("November 19, 2025")).toBe("2025-11-19");
    expect(parseEnglishDate("2026-08-01")).toBe("2026-08-01");
  });

  it("uses Date paid as the bill date when it differs from Date of issue", () => {
    const items = [
      item("Invoice number DEMO0001-0002", 50, 36),
      item("Date of issue", 280, 36),
      item("May 7, 2025", 280, 54),
      item("Date paid", 430, 36),
      item("May 9, 2025", 430, 54),
      item("Cursor", 50, 120),
      item("Bill to", 320, 120),
      item("hi@cursor.com", 50, 200),
      item("finance@example.com", 320, 200),
      item("Description Qty", 50, 320),
      item("Cursor Pro", 50, 344),
      item("Total $20.00", 400, 420),
    ];
    const row = parseInvoice({
      items,
      fullText: items.map((entry) => entry.str).join(" "),
      filename: "cursor.pdf",
    });
    expect(row.date).toBe("2025-05-09");
  });
});
