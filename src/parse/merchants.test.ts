import { describe, expect, it } from "vitest";
import { identifyPlatform, isMerchantEmail } from "./merchants.ts";

describe("merchant catalog", () => {
  it("identifies Cursor and ChatGPT from invoice text", () => {
    expect(identifyPlatform("Cursor Pro Anysphere, Inc.", null)).toBe("cursor");
    expect(identifyPlatform("ChatGPT Plus OpenAI billing@openai.com", null)).toBe("chatgpt");
  });

  it("prefers the product name when both brand words appear", () => {
    expect(identifyPlatform("Cursor docs mention ChatGPT Plus", null)).toBe("chatgpt");
    expect(identifyPlatform("OpenAI forum post about Cursor Pro", null)).toBe("cursor");
  });

  it("falls back to the filename platform when the text has no merchant fingerprint", () => {
    expect(identifyPlatform("Invoice Total $20.00", "chatgpt")).toBe("chatgpt");
    expect(identifyPlatform("Invoice Total $20.00", null)).toBe("unknown");
  });

  it("treats merchant inboxes as non-customer emails", () => {
    expect(isMerchantEmail("hi@cursor.com")).toBe(true);
    expect(isMerchantEmail("billing@openai.com")).toBe(true);
    expect(isMerchantEmail("support@anthropic.com")).toBe(true);
    expect(isMerchantEmail("hello@stripe.com")).toBe(true);
    expect(isMerchantEmail("finance@example.com")).toBe(false);
  });
});
