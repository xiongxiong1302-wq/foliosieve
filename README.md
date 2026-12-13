# FolioSieve

[简体中文](README.zh-CN.md) · [Download the offline app](https://github.com/xiongxiong1302-wq/foliosieve/releases/latest/download/FolioSieve.html) · [All 17 checks](docs/checks.md)

**What else is in the file you’re about to send?** A spreadsheet can carry a hidden cost sheet. A presentation can include private talking points. FolioSieve lets you inspect Word, Excel and PowerPoint files on your own device before sharing a copy.

![FolioSieve home screen with the local file picker and three sample files](docs/home.png)

## Try it in a minute

1. Download **FolioSieve.html** from [Releases](https://github.com/xiongxiong1302-wq/foliosieve/releases/latest). Open the saved file in a modern desktop browser. Chrome is tested. No installation or server is required.
2. Select **Try 3 sample files**. In the workshop workbook, look for a very hidden second sheet, row 3 and column C on the first sheet. Switch to the presentation to find speaker notes on slide 1 and a hidden slide 2.
3. Select **Start over** and drop in up to ten of your own files. Expand a finding for review steps. Use **Save report** for a text or JSON summary.

The app reads files in memory. It makes no network requests, follows no external links and never runs VBA. It displays filenames and some numeric positions locally. Reports omit filenames, document text, people’s names, positions and link destinations. They still reveal file types, order, counts and inspection status. Treat screenshots and reports accordingly.

## What to review

| Files | Examples of markers |
| --- | --- |
| Word · DOCX / DOCM | Comments, revision elements and direct hidden text formatting |
| Excel · XLSX / XLSM | Hidden and very hidden worksheets, rows, column ranges, defined names and comments |
| PowerPoint · PPTX / PPTM | Speaker notes, hidden slides and comments |
| Across formats | Author and organization fields, custom properties, embedded objects, external references, custom XML and VBA projects |

**Review** indicates a marker worth checking before sharing. **For information** includes common features like web links. **No matches** only covers the [documented checks and limits](docs/checks.md). **Incomplete** means the scan failed.

The tool leaves the original unchanged. Check visible contents and images separately. Review a copy with your Office editor, make the necessary edits there and scan the copy again. A clean result cannot certify a document for release.

## Command line

Download [foliosieve.cjs](https://github.com/xiongxiong1302-wq/foliosieve/releases/latest/download/foliosieve.cjs) and use Node.js 20 or newer. The CLI is bundled with its runtime dependencies.

```sh
node foliosieve.cjs --json --fail-on never draft.docx slides.pptx
node foliosieve.cjs --fail-on review -- workbook.xlsx
```

In the full release ZIP or after building from source, run the example below from the project directory.

```sh
node dist/foliosieve.cjs --fail-on never samples/Workshop-plan.xlsx
# #1 xlsx review veryHidden=1 rows=1 columns=1 identity=1
```

| Exit | Meaning |
| --- | --- |
| `0` | All files were inspected and the selected threshold was clear. |
| `1` | `review` (default) found review items, or `any` found review or informational items. |
| `2` | Invalid arguments or at least one incomplete scan. This takes precedence even with `never`. |

`--fail-on never` lets you collect findings without failing a job for those findings. `--json` emits the [versioned report](docs/checks.md#report-format). Use `--` before filenames beginning with a dash. Your shell or CI logs may record command arguments, including filenames.

## Build and test

```sh
npm ci --ignore-scripts
npm run check
npm run test:browser
```

The first command installs the locked dependencies. The second builds `dist/FolioSieve.html` and `dist/foliosieve.cjs` and runs the engine and CLI tests. The last command uses installed Chrome or a Chromium executable supplied via `CHROME_PATH`. It opens the HTML offline, checks both languages, compares exported reports, and tests desktop and narrow screens.

See [Contributing](CONTRIBUTING.md) to reproduce the samples or report an issue using fictional data.

## License

[MIT](LICENSE). Bundled libraries retain their [third-party notices](THIRD_PARTY_NOTICES.txt).
