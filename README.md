# InvoiceStatisticsTool

在浏览器中批量解析 AI 工具的 PDF 电子发票，核对费用并导出 Excel 报销表。

支持识别 Cursor、ChatGPT、Claude 和 Midjourney 发票，提取日期、邮箱、含税金额、发票号及订阅信息。可按人员、平台、支出类型和月份汇总费用，支持中英文界面。

支持 Apple 代扣的 ChatGPT 中文收据、Claude 跨年订阅周期及 Cursor 退款收据。Apple 收据使用含税支付金额和收据日期，退款按实际退回金额记为负数并抵减合计；日期以账单正文为准，不取文件名中的日期。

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

重复导入时，会按文件内容及平台、发票编号检测，提示并跳过重复项，保留原记录及手动修改；刷新恢复后的记录也会参与检测。退款与原付款分开判断，退款有收据号时按收据号区分，没有收据号时结合原发票号、退款日期和金额。缺少可用编号时按文件内容检测，同名文件不会仅因名称相同而被跳过。移除或清空后可重新导入；历史已有的重复记录不会自动删除。

## 测试与构建

```bash
npm test
npm run build
npm run preview
```

## 数据处理

发票在浏览器本地解析。邮箱与人员名称的对应关系保存在当前浏览器的 localStorage 中。当前支持带文字层的 PDF，不支持扫描件 OCR；导出前请核对金额、人员及异常提示。

导入后的发票记录及每次手动修改会自动保存在当前浏览器中，刷新或关闭后再次打开同一网址会恢复。保存的是解析后的记录，不包含原始 PDF 文件。“移除”和“清空”会同步更新本地记录；“清空”保留已有的邮箱与人员名称对应关系。更换浏览器、使用无痕模式或清除网站数据会影响恢复，重要记录可导出 Excel 备份。

真实发票、原始统计表及内部申报材料不纳入版本管理。测试使用示例数据，可通过 `node tests/fixtures/build-sample.mjs` 重新生成 PDF 测试样本。

## 技术栈

TypeScript、Vite、PDF.js、xlsx-js-style、Vitest。
