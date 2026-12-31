import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function escapePdf(text) {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildPdf(texts) {
  const content = texts.map((item) => `BT /F1 11 Tf ${item.x} ${item.y} Td (${escapePdf(item.text)}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

const cursor = buildPdf([
  { text: "Invoice number", x: 50, y: 750 },
  { text: "DEMO0001-0002", x: 150, y: 750 },
  { text: "Date of issue", x: 360, y: 750 },
  { text: "May 7, 2025", x: 450, y: 750 },
  { text: "Cursor", x: 50, y: 680 },
  { text: "Bill to", x: 320, y: 680 },
  { text: "801 West End Avenue", x: 50, y: 660 },
  { text: "TEST CUSTOMER", x: 320, y: 660 },
  { text: "hi@cursor.com", x: 50, y: 600 },
  { text: "finance@example.com", x: 320, y: 600 },
  { text: "$20.00 USD due May 7, 2025", x: 50, y: 520 },
  { text: "Description", x: 50, y: 480 },
  { text: "Qty", x: 300, y: 480 },
  { text: "Cursor Pro", x: 50, y: 458 },
  { text: "May 7 - Jun 7, 2025", x: 50, y: 442 },
  { text: "Subtotal $20.00", x: 400, y: 360 },
  { text: "Total $20.00", x: 400, y: 344 },
  { text: "Amount due $20.00 USD", x: 400, y: 328 },
  { text: "Anysphere, Inc.", x: 50, y: 80 },
]);

const outDir = join(dirname(fileURLToPath(import.meta.url)));
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "cursor-pro.pdf"), cursor);
writeFileSync(
  join(outDir, "chatgpt-plus.pdf"),
  buildPdf([
    { text: "Invoice number INV-0002", x: 50, y: 750 },
    { text: "Date of issue August 1, 2026", x: 50, y: 730 },
    { text: "OpenAI", x: 50, y: 680 },
    { text: "Bill to", x: 320, y: 680 },
    { text: "billing@openai.com", x: 50, y: 600 },
    { text: "hana@example.com", x: 320, y: 600 },
    { text: "$20.00 USD due August 1, 2026", x: 50, y: 520 },
    { text: "Description Qty", x: 50, y: 480 },
    { text: "ChatGPT Plus", x: 50, y: 458 },
    { text: "Total $20.00", x: 400, y: 360 },
  ]),
);
writeFileSync(
  join(outDir, "claude-pro.pdf"),
  buildPdf([
    { text: "Invoice number ANTH-0008", x: 50, y: 750 },
    { text: "Date of issue September 1, 2026", x: 50, y: 730 },
    { text: "Anthropic", x: 50, y: 680 },
    { text: "Bill to", x: 320, y: 680 },
    { text: "support@anthropic.com", x: 50, y: 600 },
    { text: "ada@example.com", x: 320, y: 600 },
    { text: "$20.00 USD due September 1, 2026", x: 50, y: 520 },
    { text: "Description Qty", x: 50, y: 480 },
    { text: "Claude Pro", x: 50, y: 458 },
    { text: "Sep 1 - Oct 1, 2026", x: 50, y: 442 },
    { text: "Total $20.00", x: 400, y: 360 },
  ]),
);
writeFileSync(
  join(outDir, "midjourney-standard.pdf"),
  buildPdf([
    { text: "Invoice number MJ-0042", x: 50, y: 750 },
    { text: "Date of issue July 15, 2026", x: 50, y: 730 },
    { text: "Midjourney", x: 50, y: 680 },
    { text: "Bill to", x: 320, y: 680 },
    { text: "support@midjourney.com", x: 50, y: 600 },
    { text: "bob@example.com", x: 320, y: 600 },
    { text: "$30.00 USD due July 15, 2026", x: 50, y: 520 },
    { text: "Description Qty", x: 50, y: 480 },
    { text: "Midjourney Standard", x: 50, y: 458 },
    { text: "Total $30.00", x: 400, y: 360 },
  ]),
);

console.log("wrote sample invoices");
