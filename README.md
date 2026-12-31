# InvoiceStatisticsTool

在浏览器中批量解析 AI 工具的 PDF 电子发票，核对费用并导出 Excel 报销表。

支持识别 Cursor、ChatGPT、Claude 和 Midjourney 发票，提取日期、邮箱、含税金额、发票号及订阅信息。可按人员、平台、支出类型和月份汇总费用，支持中英文界面。

## 在线使用

访问 [AI 工具费用统计](https://maqing1024.github.io/InvoiceStatisticsTool/)，即可在浏览器中导入发票并导出 Excel。

## GitHub Pages 部署

仓库的 Settings → Pages → Build and deployment → Source 选择 **GitHub Actions**。每次推送到 `master` 分支后，部署工作流会自动运行测试、构建并发布 `dist`；也可在 Actions 中手动运行 `Deploy to GitHub Pages`。

线上构建使用仓库名称作为资源路径前缀，本地开发仍沿用相对路径配置。

## 本地运行

建议使用 Node.js 22 LTS。

```bash
npm ci
npm run dev
```

打开终端中显示的本地地址，拖入 PDF 或文件夹，核对提取结果、填写支出人员，再下载 Excel。

支出人员优先取自文件名中的姓名（如 `张三_cursor_订阅费用.pdf`），未包含姓名时使用已保存的同邮箱姓名，也可手动修改。导出的“费用明细”顶部展示总金额、去重后的非空支出人数、发票笔数和费用日期区间。

## 测试与构建

```bash
npm test
npm run build
npm run preview
```

## 数据处理

发票在浏览器本地解析。邮箱与人员名称的对应关系保存在当前浏览器的 localStorage 中。当前支持带文字层的 PDF，不支持扫描件 OCR；导出前请核对金额、人员及异常提示。

真实发票、原始统计表及内部申报材料不纳入版本管理。测试使用示例数据，可通过 `node tests/fixtures/build-sample.mjs` 重新生成 PDF 测试样本。

## 技术栈

TypeScript、Vite、PDF.js、xlsx-js-style、Vitest。
