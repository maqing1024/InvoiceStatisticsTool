import { describe, expect, it } from "vitest";
import { parseFilename } from "./filename.ts";

describe("parseFilename", () => {
  it("reads platform, usage type, amount, and a name hint", () => {
    const hint = parseFilename("张三_cursor_流量费用_21.98.pdf");
    expect(hint.platform).toBe("cursor");
    expect(hint.expenseType).toBe("usage");
    expect(hint.amount).toBe(21.98);
    expect(hint.nameHint).toBe("张三");
  });

  it("treats 流订阅 as subscription, not usage", () => {
    const hint = parseFilename("李四_cursor_流订阅费用.pdf");
    expect(hint.platform).toBe("cursor");
    expect(hint.expenseType).toBe("subscription");
    expect(hint.amount).toBeNull();
    expect(hint.nameHint).toBe("李四");
  });

  it("reads ChatGPT subscription filenames", () => {
    const hint = parseFilename("王五_ChatGPT_订阅账单.pdf");
    expect(hint.platform).toBe("chatgpt");
    expect(hint.expenseType).toBe("subscription");
    expect(hint.nameHint).toBe("王五");
  });

  it("does not invent a payee from ascii prefixes", () => {
    const hint = parseFilename("Invoice-DEMO0006-0001.pdf");
    expect(hint.nameHint).toBeNull();
    expect(hint.platform).toBeNull();
  });

  it("trims filename payees and does not treat generic Chinese document titles as names", () => {
    expect(parseFilename(" 张三 _cursor.pdf").nameHint).toBe("张三");
    expect(parseFilename("发票_cursor.pdf").nameHint).toBeNull();
    expect(parseFilename("订阅费用.pdf").nameHint).toBeNull();
  });

  it("reads Claude and Midjourney filenames", () => {
    expect(parseFilename("李雷_Claude_订阅费用.pdf").platform).toBe("claude");
    expect(parseFilename("韩梅梅_Midjourney_订阅账单.pdf").platform).toBe("midjourney");
  });
});
