import XLSX from "xlsx-js-style";
import type { ExpenseType, InvoiceRow, Platform } from "../domain/types.ts";
import type { Translator } from "../i18n/index.ts";
import { formatNotes } from "../parse/notes.ts";
import { aggregateBy, dateRange, personLabel, roundMoney, totalAmount, uniqueLabels, type AggRow } from "./summary.ts";

const MONEY = '"US$"#,##0.00;[Red]\\-"US$"#,##0.00';
const PCT = "0.0%";
const NAVY = "1E3A5F";
const WHITE = "FFFFFF";
const INK = "1E293B";
const MUTED = "64748B";
const ALT = "F3F6FA";
const TOTAL_BG = "E8F0FE";
const KPI_BG = "F8FAFC";
const PASS = "ECFDF5";
const LINE = "D0D7E2";

const PLATFORM_BG: Record<Platform, string> = {
  cursor: "DBEAFE",
  chatgpt: "D1FAE5",
  claude: "EDE9FE",
  midjourney: "FCE7F3",
  unknown: "F1F5F9",
};

const TYPE_BG: Record<ExpenseType, string> = {
  subscription: "EEF2FF",
  usage: "FEF3C7",
  refund: "FEE2E2",
  unknown: "F1F5F9",
};

type CellStyle = {
  font: { name: string; sz: number; bold?: boolean; color: { rgb: string } };
  fill: { patternType: "solid"; fgColor: { rgb: string } };
  alignment: { vertical: "center"; horizontal: string; wrapText?: boolean };
  border: typeof BORDER;
  numFmt?: string;
};

const BORDER = {
  top: { style: "thin", color: { rgb: LINE } },
  bottom: { style: "thin", color: { rgb: LINE } },
  left: { style: "thin", color: { rgb: LINE } },
  right: { style: "thin", color: { rgb: LINE } },
};

function style(opts: { bg: string; color?: string; bold?: boolean; sz?: number; align?: string; wrap?: boolean; numFmt?: string }): CellStyle {
  return {
    font: {
      name: "微软雅黑",
      sz: opts.sz ?? 10,
      bold: opts.bold,
      color: { rgb: opts.color ?? INK },
    },
    fill: { patternType: "solid", fgColor: { rgb: opts.bg } },
    alignment: {
      vertical: "center",
      horizontal: opts.align ?? "center",
      wrapText: opts.wrap,
    },
    border: BORDER,
    ...(opts.numFmt ? { numFmt: opts.numFmt } : {}),
  };
}

function addr(row: number, col: number): string {
  let n = col + 1;
  let colName = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    colName = String.fromCharCode(65 + rem) + colName;
    n = Math.floor((n - 1) / 26);
  }
  return `${colName}${row + 1}`;
}

function set(sheet: Record<string, unknown>, row: number, col: number, value: string | number, cellStyle: CellStyle): void {
  const cell: Record<string, unknown> = {
    v: value,
    t: typeof value === "number" ? "n" : "s",
    s: cellStyle,
  };
  if (cellStyle.numFmt) cell.z = cellStyle.numFmt;
  sheet[addr(row, col)] = cell;
}

function fillRange(sheet: Record<string, unknown>, row: number, from: number, to: number, cellStyle: CellStyle): void {
  for (let col = from; col <= to; col += 1) {
    if (!sheet[addr(row, col)]) set(sheet, row, col, "", cellStyle);
  }
}

export function buildWorkbook(rows: InvoiceRow[], t: Translator) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, buildDetailSheet(rows, t), t("excel.sheetDetail"));
  XLSX.utils.book_append_sheet(workbook, buildSummarySheet(rows, t), t("excel.sheetSummary"));
  return workbook;
}

export function exportFileName(rows: InvoiceRow[], t: Translator): string {
  const { min } = dateRange(rows);
  return t("excel.file", { date: min || new Date().toISOString().slice(0, 10) });
}

export function exportExcel(rows: InvoiceRow[], t: Translator): void {
  XLSX.writeFile(buildWorkbook(rows, t), exportFileName(rows, t));
}

function buildDetailSheet(rows: InvoiceRow[], t: Translator) {
  const sheet: Record<string, unknown> = {};
  const { min, max } = dateRange(rows);
  const total = totalAmount(rows);
  const title = min ? t("excel.title", { date: min }) : t("excel.titlePlain");
  const subtitle = t("excel.subtitle", {
    min: min || "—",
    max: max || "—",
    n: rows.length,
  });

  const titleStyle = style({ bg: WHITE, color: NAVY, bold: true, sz: 18, align: "left", wrap: true });
  titleStyle.border = emptyBorder();
  const subStyle = style({ bg: WHITE, color: MUTED, sz: 9, align: "left", wrap: true });
  subStyle.border = emptyBorder();

  set(sheet, 0, 0, title, titleStyle);
  set(sheet, 1, 0, subtitle, subStyle);
  sheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
    { s: { r: 2, c: 1 }, e: { r: 2, c: 2 } },
    { s: { r: 2, c: 8 }, e: { r: 2, c: 9 } },
    { s: { r: rows.length + 4, c: 0 }, e: { r: rows.length + 4, c: 5 } },
  ];

  const peopleCount = new Set(rows.map((row) => row.personName.trim()).filter(Boolean)).size;
  const statLabel = style({ bg: KPI_BG, color: MUTED, wrap: true });
  const statValue = style({ bg: KPI_BG, color: NAVY, bold: true });
  set(sheet, 2, 0, t("summary.total"), statLabel);
  set(sheet, 2, 1, total, style({ bg: KPI_BG, color: NAVY, bold: true, numFmt: MONEY }));
  set(sheet, 2, 2, "", statValue);
  set(sheet, 2, 3, t("summary.peopleCount"), statLabel);
  set(sheet, 2, 4, peopleCount, statValue);
  set(sheet, 2, 5, t("summary.invoiceCountLabel"), statLabel);
  set(sheet, 2, 6, rows.length, statValue);
  set(sheet, 2, 7, t("summary.dateRange"), statLabel);
  set(sheet, 2, 8, min && max ? `${min} ~ ${max}` : "—", statValue);
  set(sheet, 2, 9, "", statValue);

  const headers = [
    t("table.date"),
    t("table.platform"),
    t("table.type"),
    t("table.person"),
    t("table.email"),
    t("table.status"),
    t("table.amount"),
    t("table.notes"),
    t("table.source"),
    t("table.invoiceNo"),
  ];
  const headerStyle = style({ bg: NAVY, color: WHITE, bold: true, sz: 10 });
  headers.forEach((text, col) => set(sheet, 3, col, text, headerStyle));

  rows.forEach((row, index) => {
    const r = 4 + index;
    const bg = index % 2 === 0 ? WHITE : ALT;
    const base = style({ bg });
    const left = style({ bg, align: "left", wrap: true });
    set(sheet, r, 0, row.date, base);
    set(sheet, r, 1, t(`platform.${row.platform}`), style({ bg: PLATFORM_BG[row.platform] }));
    set(sheet, r, 2, t(`type.${row.expenseType}`), style({ bg: TYPE_BG[row.expenseType] }));
    set(sheet, r, 3, row.personName, base);
    set(sheet, r, 4, row.invoiceEmail, left);
    set(sheet, r, 5, t(`status.${row.status}`), style({ bg: PASS }));
    set(sheet, r, 6, row.amount ?? 0, style({ bg, numFmt: MONEY }));
    set(sheet, r, 7, formatNotes(row, t), left);
    set(sheet, r, 8, row.sourceFile, left);
    set(sheet, r, 9, row.invoiceNumber, base);
  });

  const totalRow = 4 + rows.length;
  const totalStyle = style({ bg: TOTAL_BG, bold: true });
  set(sheet, totalRow, 0, t("excel.total"), totalStyle);
  fillRange(sheet, totalRow, 1, 5, totalStyle);
  set(sheet, totalRow, 6, total, style({ bg: TOTAL_BG, bold: true, numFmt: MONEY }));
  fillRange(sheet, totalRow, 7, 9, totalStyle);

  sheet["!ref"] = `A1:J${totalRow + 1}`;
  sheet["!cols"] = [{ wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 28 }, { wch: 12 }, { wch: 18 }, { wch: 62 }, { wch: 36 }, { wch: 18 }];
  sheet["!rows"] = [{ hpt: 32 }, { hpt: 18 }, { hpt: 28 }, { hpt: 24 }, ...rows.map(() => ({ hpt: 36 })), { hpt: 26 }];
  return sheet;
}

function emptyBorder() {
  return {
    top: { style: "thin", color: { rgb: WHITE } },
    bottom: { style: "thin", color: { rgb: WHITE } },
    left: { style: "thin", color: { rgb: WHITE } },
    right: { style: "thin", color: { rgb: WHITE } },
  };
}

function buildSummarySheet(rows: InvoiceRow[], t: Translator) {
  const sheet: Record<string, unknown> = {};
  const total = totalAmount(rows);
  const { min, max } = dateRange(rows);
  const people = aggregateBy(rows, (row) => personLabel(row, t));
  const platforms = aggregateBy(rows, (row) => t(`platform.${row.platform}`));
  const types = aggregateBy(rows, (row) => t(`type.${row.expenseType}`));
  const months = aggregateBy(rows, (row) => (row.date ? row.date.slice(0, 7) : t("summary.unnamed")), "label");

  const titleStyle = style({ bg: WHITE, color: NAVY, bold: true, sz: 18, align: "left" });
  titleStyle.border = emptyBorder();
  const subStyle = style({ bg: WHITE, color: MUTED, sz: 9, align: "left", wrap: true });
  subStyle.border = emptyBorder();
  set(sheet, 0, 0, t("excel.summaryTitle"), titleStyle);
  set(sheet, 1, 0, t("excel.summarySubtitle"), subStyle);

  const kpiLabel = style({ bg: KPI_BG, color: MUTED, sz: 9 });
  const kpiValue = style({ bg: KPI_BG, color: NAVY, bold: true, sz: 16 });
  const kpiHint = style({ bg: KPI_BG, color: MUTED, sz: 8, wrap: true });
  const kpis: [string, string | number, string, number, string?][] = [
    [t("summary.total"), total, t("summary.invoiceCount", { n: rows.length }), 0, MONEY],
    [t("summary.people"), String(people.length), uniqueLabels(people), 2],
    [t("summary.platforms"), String(platforms.length), platforms.map((row) => row.label).join("、"), 4],
    [t("summary.types"), String(types.length), types.map((row) => row.label).join("、"), 6],
    [t("summary.start"), min, t("summary.firstDate"), 8],
    [t("summary.end"), max, t("summary.lastDate"), 10],
  ];
  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 11 } },
  ];
  for (const [label, value, hint, col, numFmt] of kpis) {
    set(sheet, 3, col, label, kpiLabel);
    set(sheet, 3, col + 1, "", kpiLabel);
    if (typeof value === "number") set(sheet, 4, col, value, style({ bg: KPI_BG, color: NAVY, bold: true, sz: 16, numFmt }));
    else set(sheet, 4, col, value, kpiValue);
    set(sheet, 4, col + 1, "", kpiValue);
    set(sheet, 5, col, hint, kpiHint);
    set(sheet, 5, col + 1, "", kpiHint);
    merges.push(
      { s: { r: 3, c: col }, e: { r: 3, c: col + 1 } },
      { s: { r: 4, c: col }, e: { r: 4, c: col + 1 } },
      { s: { r: 5, c: col }, e: { r: 5, c: col + 1 } },
    );
  }

  writeAggBlock(sheet, 7, 0, t("summary.byPerson"), people, total, t, merges);
  writeAggBlock(sheet, 7, 5, t("summary.byPlatform"), platforms, total, t, merges);
  const typeStart = 9 + Math.max(people.length, platforms.length);
  writeAggBlock(sheet, typeStart, 0, t("summary.byType"), types, total, t, merges);
  writeAggBlock(sheet, typeStart, 5, t("summary.byMonth"), months, total, t, merges);

  const checkStart = typeStart + Math.max(types.length, months.length) + 4;
  writeCheckBlock(sheet, checkStart, people, platforms, types, months, total, t, merges);

  const noteRow = checkStart + 8;
  const noteStyle = style({ bg: WHITE, color: MUTED, sz: 8, align: "left", wrap: true });
  noteStyle.border = emptyBorder();
  set(sheet, noteRow, 0, t("excel.footnote"), noteStyle);
  merges.push({ s: { r: noteRow, c: 0 }, e: { r: noteRow, c: 8 } });

  sheet["!merges"] = merges;
  sheet["!ref"] = `A1:L${noteRow + 1}`;
  sheet["!cols"] = Array.from({ length: 12 }, () => ({ wch: 14 }));
  sheet["!rows"] = [{ hpt: 32 }, { hpt: 18 }, { hpt: 10 }];
  return sheet;
}

function writeAggBlock(
  sheet: Record<string, unknown>,
  startRow: number,
  startCol: number,
  title: string,
  items: AggRow[],
  total: number,
  t: Translator,
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[],
): void {
  const titleStyle = style({ bg: NAVY, color: WHITE, bold: true, align: "left" });
  set(sheet, startRow, startCol, title, titleStyle);
  fillRange(sheet, startRow, startCol + 1, startCol + 3, titleStyle);
  merges.push({ s: { r: startRow, c: startCol }, e: { r: startRow, c: startCol + 3 } });

  const head = style({ bg: TOTAL_BG, bold: true });
  [t("summary.dim"), t("summary.amountUsd"), t("summary.share"), t("summary.count")].forEach((text, offset) => {
    set(sheet, startRow + 1, startCol + offset, text, head);
  });

  items.forEach((item, index) => {
    const bg = index % 2 === 0 ? WHITE : ALT;
    const r = startRow + 2 + index;
    set(sheet, r, startCol, item.label, style({ bg, align: "left" }));
    set(sheet, r, startCol + 1, item.amount, style({ bg, numFmt: MONEY }));
    set(sheet, r, startCol + 2, item.share, style({ bg, numFmt: PCT }));
    set(sheet, r, startCol + 3, item.count, style({ bg }));
  });

  const sumRow = startRow + 2 + items.length;
  const sumStyle = style({ bg: TOTAL_BG, bold: true });
  set(sheet, sumRow, startCol, t("summary.sum"), sumStyle);
  set(sheet, sumRow, startCol + 1, total, style({ bg: TOTAL_BG, bold: true, numFmt: MONEY }));
  set(sheet, sumRow, startCol + 2, total === 0 ? 0 : 1, style({ bg: TOTAL_BG, bold: true, numFmt: PCT }));
  set(
    sheet,
    sumRow,
    startCol + 3,
    items.reduce((sum, item) => sum + item.count, 0),
    sumStyle,
  );
}

function writeCheckBlock(
  sheet: Record<string, unknown>,
  startRow: number,
  people: AggRow[],
  platforms: AggRow[],
  types: AggRow[],
  months: AggRow[],
  total: number,
  t: Translator,
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[],
): void {
  const titleStyle = style({ bg: NAVY, color: WHITE, bold: true, align: "left" });
  set(sheet, startRow, 0, t("summary.checkTitle"), titleStyle);
  fillRange(sheet, startRow, 1, 8, titleStyle);
  merges.push({ s: { r: startRow, c: 0 }, e: { r: startRow, c: 8 } });

  const head = style({ bg: TOTAL_BG, bold: true });
  [t("summary.checkItem"), t("summary.checkValue"), t("summary.checkDetail"), t("summary.checkDiff"), t("summary.checkResult")].forEach((text, col) =>
    set(sheet, startRow + 1, col, text, head),
  );

  const checks = [
    [t("summary.checkPeople"), roundMoney(people.reduce((sum, item) => sum + item.amount, 0))],
    [t("summary.checkPlatform"), roundMoney(platforms.reduce((sum, item) => sum + item.amount, 0))],
    [t("summary.checkType"), roundMoney(types.reduce((sum, item) => sum + item.amount, 0))],
    [t("summary.checkMonth"), roundMoney(months.reduce((sum, item) => sum + item.amount, 0))],
  ] as const;

  checks.forEach(([label, value], index) => {
    const r = startRow + 2 + index;
    const diff = roundMoney(value - total);
    const pass = diff === 0;
    const bg = WHITE;
    set(sheet, r, 0, label, style({ bg, align: "left" }));
    set(sheet, r, 1, value, style({ bg, numFmt: MONEY }));
    set(sheet, r, 2, total, style({ bg, numFmt: MONEY }));
    set(sheet, r, 3, diff, style({ bg, numFmt: MONEY }));
    set(sheet, r, 4, pass ? t("summary.pass") : t("summary.fail"), style({ bg: pass ? PASS : "FEE2E2" }));
  });
}
