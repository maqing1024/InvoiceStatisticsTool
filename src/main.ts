import "./style.css";
import type { ExpenseType, InvoiceRow, Platform, TextItem } from "./domain/types.ts";
import { aggregateBy, dateRange, personLabel, totalAmount as sumAmount, uniqueLabels } from "./export/summary.ts";
import { createTranslator, readLang, saveLang, type Lang, type Translator } from "./i18n/index.ts";
import { errorRow, parseInvoice } from "./parse/invoice.ts";
import { PLATFORM_SELECT_IDS } from "./parse/merchants.ts";
import { formatNotes } from "./parse/notes.ts";
import { applyPersonToSameEmail, fillEmptyPersons, loadPersonMap, lookupPerson, rememberPerson, savePersonMap } from "./parse/personMap.ts";
import { extractPdfText } from "./pdf/extract.ts";
import { filesFromDataTransfer, isInvoicePdf } from "./files/fromDrop.ts";
import { loadInvoices, saveInvoices } from "./storage/invoices.ts";
import { createImportIdentity, findDuplicate, fingerprintFile } from "./parse/duplicates.ts";

type AppState = {
  lang: Lang;
  rows: InvoiceRow[];
  parsing: boolean;
  progressDone: number;
  progressTotal: number;
  dragOver: boolean;
  personMap: Record<string, string>;
  saveFailed: boolean;
  duplicates: { filename: string; existingFilename: string }[];
};

const savedInvoices = loadInvoices();
const state: AppState = {
  lang: readLang(),
  rows: savedInvoices.rows,
  parsing: false,
  progressDone: 0,
  progressTotal: 0,
  dragOver: false,
  personMap: loadPersonMap(),
  saveFailed: savedInvoices.failed,
  duplicates: [],
};

function t(key: string, vars?: Record<string, string | number>): string {
  return createTranslator(state.lang)(key, vars);
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function formatAmount(value: number | null): string {
  if (value === null) return "";
  return value.toFixed(2);
}

function formatUsd(value: number): string {
  return `US$${value.toFixed(2)}`;
}

function optionList(selected: string, values: string[], prefix: string): string {
  return values
    .map((value) => {
      const current = value === selected ? " selected" : "";
      return `<option value="${value}"${current}>${escapeHtml(t(`${prefix}.${value}`))}</option>`;
    })
    .join("");
}

function warningList(row: InvoiceRow, translate: Translator): string {
  const flags = row.warnings.map((code) => translate(`warning.${code}`));
  if (row.error) flags.push(row.error);
  if (row.nameHint) flags.push(translate("hint.filenameName", { name: row.nameHint }));
  return flags.map((text) => `<span class="flag">${escapeHtml(text)}</span>`).join("");
}

function renderRow(row: InvoiceRow): string {
  const flagged = row.platform === "unknown" || row.warnings.length > 0;
  return `
    <tr data-id="${row.id}" class="${flagged ? "is-flagged" : ""}">
      <td><input data-field="date" type="date" value="${escapeHtml(row.date)}" /></td>
      <td class="cell-platform is-${row.platform}">
        <select data-field="platform">
          ${optionList(row.platform, PLATFORM_SELECT_IDS, "platform")}
        </select>
      </td>
      <td class="cell-type is-${row.expenseType}">
        <select data-field="expenseType">
          ${optionList(row.expenseType, ["subscription", "usage", "refund", "unknown"], "type")}
        </select>
      </td>
      <td>
        <input data-field="personName" type="text" value="${escapeHtml(row.personName)}" placeholder="${escapeHtml(t("person.placeholder"))}" autocomplete="off" />
      </td>
      <td><input data-field="invoiceEmail" type="email" value="${escapeHtml(row.invoiceEmail)}" /></td>
      <td><span class="pill is-paid">${escapeHtml(t(`status.${row.status}`))}</span></td>
      <td class="amount"><span class="usd">US$</span><input data-field="amount" type="number" step="0.01" value="${formatAmount(row.amount)}" /></td>
      <td><textarea data-field="notes" rows="2">${escapeHtml(formatNotes(row, t))}</textarea></td>
      <td class="source" title="${escapeHtml(row.sourceFile)}">${escapeHtml(row.sourceFile)}</td>
      <td><input data-field="invoiceNumber" type="text" value="${escapeHtml(row.invoiceNumber)}" /></td>
      <td class="flags">${warningList(row, t)}</td>
      <td><button type="button" class="link" data-action="delete">${escapeHtml(t("table.delete"))}</button></td>
    </tr>
  `;
}

function renderKpis(): string {
  const people = aggregateBy(state.rows, (row) => personLabel(row, t));
  const platforms = aggregateBy(state.rows, (row) => t(`platform.${row.platform}`));
  const types = aggregateBy(state.rows, (row) => t(`type.${row.expenseType}`));
  const { min, max } = dateRange(state.rows);
  const cards = [
    [t("summary.total"), formatUsd(sumAmount(state.rows)), t("summary.invoiceCount", { n: state.rows.length })],
    [t("summary.people"), String(people.length), uniqueLabels(people)],
    [t("summary.platforms"), String(platforms.length), platforms.map((row) => row.label).join("、")],
    [t("summary.types"), String(types.length), types.map((row) => row.label).join("、")],
    [t("summary.start"), min || "—", t("summary.firstDate")],
    [t("summary.end"), max || "—", t("summary.lastDate")],
  ];
  return `<section class="kpis">${cards
    .map(
      ([label, value, hint]) => `
        <article>
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(value)}</strong>
          <small>${escapeHtml(hint)}</small>
        </article>`,
    )
    .join("")}</section>`;
}

function render(): void {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) return;
  document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
  const { min, max } = dateRange(state.rows);
  const pageTitle = state.rows.length && min ? t("excel.title", { date: min }) : t("app.title");
  document.title = pageTitle;

  const hasRows = state.rows.length > 0;
  app.innerHTML = `
    <header class="top">
      <div>
        <p class="eyebrow">Phase 1</p>
        <h1>${escapeHtml(pageTitle)}</h1>
        <p class="lede">${escapeHtml(
          hasRows ? t("excel.subtitle", { min: min || "—", max: max || "—", n: state.rows.length }) : t("app.subtitle"),
        )}</p>
      </div>
      <div class="lang">
        <button type="button" data-lang="zh" class="${state.lang === "zh" ? "is-on" : ""}">${escapeHtml(t("lang.zh"))}</button>
        <button type="button" data-lang="en" class="${state.lang === "en" ? "is-on" : ""}">${escapeHtml(t("lang.en"))}</button>
      </div>
    </header>

    <p class="privacy">${escapeHtml(t("app.privacy"))}</p>
    <p id="storage-error" class="privacy" role="alert" ${state.saveFailed ? "" : "hidden"}>${escapeHtml(t("storage.error"))}</p>

    <section class="drop ${state.dragOver ? "is-over" : ""}" id="dropzone">
      <strong>${escapeHtml(t("drop.title"))}</strong>
      <span>${escapeHtml(t("drop.hint"))}</span>
      <div class="picks">
        <label class="pick">
          ${escapeHtml(t("drop.button"))}
          <input id="file-input" type="file" accept="application/pdf,.pdf" multiple />
        </label>
        <label class="pick is-ghost">
          ${escapeHtml(t("drop.folder"))}
          <input id="folder-input" type="file" webkitdirectory directory multiple />
        </label>
      </div>
    </section>

    <section class="toolbar">
      <div class="meta">
        <span>${escapeHtml(t("toolbar.count", { n: state.rows.length }))}</span>
        <span>${escapeHtml(t("toolbar.total", { amount: sumAmount(state.rows).toFixed(2) }))}</span>
        ${state.parsing ? `<span class="progress">${escapeHtml(t("progress.parsing", { done: state.progressDone, total: state.progressTotal }))}</span>` : ""}
      </div>
      <div class="actions">
        <button type="button" data-action="clear" ${hasRows ? "" : "disabled"}>${escapeHtml(t("toolbar.clear"))}</button>
        <button type="button" class="primary" data-action="export" ${hasRows ? "" : "disabled"}>${escapeHtml(t("toolbar.export"))}</button>
      </div>
    </section>

    ${state.duplicates.length ? `<section id="duplicate-notice" class="privacy" role="status" aria-live="polite">
      <strong>${escapeHtml(t("import.duplicates", { n: state.duplicates.length }))}</strong>
      <ul>${state.duplicates.map(({ filename, existingFilename }) => `<li>${escapeHtml(t("import.duplicateFile", { filename, existingFilename }))}</li>`).join("")}</ul>
    </section>` : ""}

    ${hasRows ? renderKpis() : ""}

    ${
      hasRows
        ? `<div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>${escapeHtml(t("table.date"))}</th>
                  <th>${escapeHtml(t("table.platform"))}</th>
                  <th>${escapeHtml(t("table.type"))}</th>
                  <th>${escapeHtml(t("table.person"))}</th>
                  <th>${escapeHtml(t("table.email"))}</th>
                  <th>${escapeHtml(t("table.status"))}</th>
                  <th>${escapeHtml(t("table.amount"))}</th>
                  <th>${escapeHtml(t("table.notes"))}</th>
                  <th>${escapeHtml(t("table.source"))}</th>
                  <th>${escapeHtml(t("table.invoiceNo"))}</th>
                  <th>${escapeHtml(t("table.warnings"))}</th>
                  <th>${escapeHtml(t("table.actions"))}</th>
                </tr>
              </thead>
              <tbody>
                ${state.rows.map(renderRow).join("")}
              </tbody>
            </table>
          </div>`
        : `<section class="empty">
            <h2>${escapeHtml(t("empty.title"))}</h2>
            <p>${escapeHtml(t("empty.body"))}</p>
          </section>`
    }
  `;
}

function findRow(id: string): InvoiceRow | undefined {
  return state.rows.find((row) => row.id === id);
}

function persistInvoices(): void {
  state.saveFailed = !saveInvoices(state.rows);
  const message = document.querySelector<HTMLElement>("#storage-error");
  if (message) {
    message.hidden = !state.saveFailed;
    message.textContent = t("storage.error");
  }
}

function sortRows(): void {
  state.rows.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.sourceFile.localeCompare(b.sourceFile, "zh"));
}

async function parseFiles(files: File[]): Promise<void> {
  const pdfs = files.filter(isInvoicePdf);
  if (pdfs.length === 0) return;

  state.parsing = true;
  state.progressDone = 0;
  state.progressTotal = pdfs.length;
  state.duplicates = [];
  render();

  for (const file of pdfs) {
    let row: InvoiceRow;
    let items: TextItem[] = [];
    let fileHash: string | null = null;
    try {
      const data = await file.arrayBuffer();
      fileHash = await fingerprintFile(data);
      const extracted = await extractPdfText(data);
      items = extracted.items;
      row = parseInvoice({ items, fullText: extracted.fullText, filename: file.name });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      row = errorRow(file.name, message);
    }
    row.importIdentity = createImportIdentity(row, fileHash, items);
    const duplicate = findDuplicate(row, state.rows);
    if (duplicate) {
      state.duplicates.push({ filename: file.name, existingFilename: duplicate.sourceFile });
    } else {
      state.rows.push(row);
      fillEmptyPersons(state.rows, state.personMap);
      sortRows();
      persistInvoices();
    }
    state.progressDone += 1;
    render();
  }

  state.parsing = false;
  render();
}

function applyFieldEdit(target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, commit = false): boolean {
  const field = target.dataset.field;
  const rowEl = target.closest("tr");
  if (!field || !rowEl?.dataset.id) return false;
  const row = findRow(rowEl.dataset.id);
  if (!row) return false;

  if (field === "date") row.date = target.value;
  if (field === "platform") row.platform = target.value as Platform;
  if (field === "expenseType") row.expenseType = target.value as ExpenseType;
  if (field === "invoiceNumber") row.invoiceNumber = target.value;
  if (field === "notes") row.notesOverride = target.value;
  if (field === "amount") {
    row.amount = target.value === "" ? null : Number(target.value);
  }
  if (field === "personName") {
    row.personName = commit ? target.value.trim() : target.value;
    if (commit) target.value = row.personName;
  }
  if (field === "invoiceEmail") {
    row.invoiceEmail = commit ? target.value.trim() : target.value;
    if (commit) target.value = row.invoiceEmail;
  }
  if (!commit) return false;
  return confirmPerson(row, rowEl);
}

function confirmPerson(row: InvoiceRow, rowEl?: Element): boolean {
  if (!row.personName.trim()) {
    const known = lookupPerson(state.personMap, row.invoiceEmail);
    if (known) {
      row.personName = known;
      const input = rowEl?.querySelector('input[data-field="personName"]');
      if (input instanceof HTMLInputElement) input.value = known;
    }
  }
  const name = row.personName.trim();
  if (!name) return false;
  state.personMap = rememberPerson(state.personMap, row.invoiceEmail, name);
  savePersonMap(state.personMap);
  // 仅在确认后写入同邮箱空行，避免输入过程中的半成品姓名把空行占死。
  return applyPersonToSameEmail(state.rows, row.id, row.invoiceEmail, name).length > 0;
}

function refreshKpis(): void {
  const el = document.querySelector(".kpis");
  if (el) el.outerHTML = renderKpis();
}

function flushEdits(): void {
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[data-field]").forEach((el) => {
    applyFieldEdit(el, false);
  });
  for (const row of state.rows) {
    row.personName = row.personName.trim();
    row.invoiceEmail = row.invoiceEmail.trim();
    if (row.personName) {
      state.personMap = rememberPerson(state.personMap, row.invoiceEmail, row.personName);
    }
  }
  savePersonMap(state.personMap);
  fillEmptyPersons(state.rows, state.personMap);
  persistInvoices();
}

function bind(): void {
  const app = document.querySelector("#app");
  if (!app) return;

  app.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    const lang = target.dataset.lang;
    if (lang === "zh" || lang === "en") {
      flushEdits();
      state.lang = lang;
      saveLang(lang);
      render();
      return;
    }

    const action = target.dataset.action;
    if (action === "export") {
      flushEdits();
      render();
      void import("./export/excel.ts").then(({ exportExcel }) => {
        exportExcel(state.rows, t);
      });
      return;
    }
    if (action === "clear") {
      state.rows = [];
      state.duplicates = [];
      persistInvoices();
      render();
      return;
    }
    if (action === "delete") {
      const row = target.closest("tr");
      if (!row) return;
      state.rows = state.rows.filter((item) => item.id !== row.dataset.id);
      persistInvoices();
      render();
    }
  });

  app.addEventListener("change", (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && (target.id === "file-input" || target.id === "folder-input") && target.files) {
      void parseFiles([...target.files]);
      target.value = "";
      return;
    }
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) {
      const filledOthers = applyFieldEdit(target, true);
      persistInvoices();
      if (filledOthers) render();
      else refreshKpis();
    }
  });

  app.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    applyFieldEdit(target, false);
    persistInvoices();
    if (target.dataset.field !== "personName" && target.dataset.field !== "invoiceEmail") {
      refreshKpis();
    }
  });

  app.addEventListener("keydown", (event) => {
    if (!(event instanceof KeyboardEvent) || event.key !== "Enter") return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.dataset.field !== "personName" && target.dataset.field !== "invoiceEmail") return;
    event.preventDefault();
    target.blur();
  });

  document.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (!state.dragOver) {
      state.dragOver = true;
      document.querySelector("#dropzone")?.classList.add("is-over");
    }
  });

  document.addEventListener("dragleave", (event) => {
    if (event.target === document.body || event.target === document.documentElement) {
      state.dragOver = false;
      document.querySelector("#dropzone")?.classList.remove("is-over");
    }
  });

  document.addEventListener("drop", (event) => {
    event.preventDefault();
    state.dragOver = false;
    const data = event.dataTransfer;
    render();
    if (!data) return;
    void filesFromDataTransfer(data)
      .then((files) => parseFiles(files))
      .catch(() => parseFiles([...data.files]));
  });
}

render();
bind();
