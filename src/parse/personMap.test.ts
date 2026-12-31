import { describe, expect, it } from "vitest";
import { applyPersonToSameEmail, emailKey, fillEmptyPersons, lookupPerson, rememberPerson } from "./personMap.ts";
import type { InvoiceRow } from "../domain/types.ts";

function row(partial: Partial<InvoiceRow>): InvoiceRow {
  return {
    id: "1",
    sourceFile: "a.pdf",
    date: "2026-08-28",
    platform: "cursor",
    expenseType: "subscription",
    personName: "",
    invoiceEmail: "",
    status: "paid",
    amount: 20,
    currency: "USD",
    invoiceNumber: "A-1",
    product: "Cursor Pro",
    period: "",
    hasCredit: false,
    taxRate: "",
    notesOverride: null,
    nameHint: null,
    filenameAmount: null,
    warnings: [],
    error: null,
    ...partial,
  };
}

describe("personMap", () => {
  it("normalizes email keys", () => {
    expect(emailKey("  Ada@Example.com ")).toBe("ada@example.com");
  });

  it("remembers a typed payee against an invoice email", () => {
    const map = rememberPerson({}, "ada@example.com", "张三");
    expect(lookupPerson(map, "ADA@example.com")).toBe("张三");
    expect(rememberPerson(map, "", "张三")).toEqual(map);
  });

  it("fills empty rows that share the same email and leaves other names alone", () => {
    const rows = [
      row({ id: "a", invoiceEmail: "ada@example.com", personName: "张三" }),
      row({ id: "b", invoiceEmail: "ADA@example.com", personName: "" }),
      row({ id: "c", invoiceEmail: "ada@example.com", personName: "王五" }),
      row({ id: "d", invoiceEmail: "bob@example.com", personName: "" }),
    ];
    const changed = applyPersonToSameEmail(rows, "a", "ada@example.com", "张三");
    expect(changed.map((item) => item.id)).toEqual(["b"]);
    expect(rows[1].personName).toBe("张三");
    expect(rows[2].personName).toBe("王五");
    expect(rows[3].personName).toBe("");
  });

  it("does not overwrite a name already filled from a partial confirm", () => {
    const rows = [
      row({ id: "a", invoiceEmail: "ada@example.com", personName: "张三" }),
      row({ id: "b", invoiceEmail: "ada@example.com", personName: "张" }),
    ];
    applyPersonToSameEmail(rows, "a", "ada@example.com", "张三");
    expect(rows[1].personName).toBe("张");
  });

  it("applies a remembered map only to empty payee cells", () => {
    const rows = [row({ id: "a", invoiceEmail: "ada@example.com", personName: "" }), row({ id: "b", invoiceEmail: "ada@example.com", personName: "已有" })];
    fillEmptyPersons(rows, { "ada@example.com": "张三" });
    expect(rows[0].personName).toBe("张三");
    expect(rows[1].personName).toBe("已有");
  });
});
