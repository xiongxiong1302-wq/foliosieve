# Contributing

Bug reports in English or Chinese are welcome. Do not attach real documents, private paths, production logs or screenshots that show personal data. Start with a blank file and invented content.

## Reproduce a finding

1. Tell us the file format, editor version, operating system, browser or Node version, and FolioSieve version.
2. Describe the smallest sequence of edits that reproduces the problem. For example, create a blank workbook, add a second sheet, hide it and save an XLSX copy.
3. Include the expected check ID and count, and the observed result or error code. Review any report yourself before posting it.

## Work on the code

Use Node.js 20 or newer. Install dependencies with `npm ci --ignore-scripts`. Run `npm run check` to build and test both bundles, then `npm run test:browser` with Chrome installed. Set `CHROME_PATH` to select another Chromium executable.

- `src/archive.js` reads bounded ZIP entries. `src/inspect.js` defines the inspection rules and the report allowlist.
- `src/labels.js` and `web/copy.js` keep English and Chinese guidance together.
- `src/cli.js` and `web/worker.js` share the same inspection engine.
- `scripts/build.js` produces the offline HTML and CLI in `dist/`.

For a new rule, add a positive case and a nearby case that should stay clear, update both languages, document the count unit and check report privacy. Avoid copying user-controlled strings into reports or exception messages. Keep the browser usable from a local file with networking disabled.

## Fictional samples

The three committed examples are sufficient for normal builds. To regenerate them, use a separate Python environment with `python-docx==1.2.0`, `openpyxl==3.1.5` and `python-pptx==1.0.2`, then run `npm run examples`. This overwrites the sample files. Inspect any changes to document content and metadata before committing.
