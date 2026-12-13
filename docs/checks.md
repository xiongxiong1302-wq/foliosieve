# Inspection reference

FolioSieve reads the package manifest and the root office document relationship to identify the format. It examines XML and relationship files in memory, with additional checks on part names. It never contacts the targets of links or executes document code.

## Markers

Each row describes the unit counted. Review markers take priority over informational ones when assigning a file status. A marker may be intentional. Counts do not measure sensitivity.

| ID | Level | What is counted |
| --- | --- | --- |
| `comments` | Review | Word comment elements, Excel comments and threaded comments, and PowerPoint comment elements. Replies stored as comments count separately. |
| `changes` | Review | Selected Word insertions, deletions, moves, cell revisions and property changes. A single edit can generate several markers. |
| `hiddenText` | Review | Active Word `vanish` elements outside style parts. Inherited styles are outside scope. |
| `hidden` | Review | Excel sheets with state `hidden`. |
| `veryHidden` | Review | Excel sheets with state `veryHidden`. |
| `rows` | Review | Excel rows with the hidden flag. Filters and grouping can set this flag. |
| `columns` | Review | Hidden column range records. One record can span multiple columns. |
| `notes` | Review | Notes slides containing nonblank drawing text in a shape. Excludes date, header, footer, slide number and slide image placeholders. |
| `slides` | Review | Slides with the show flag explicitly turned off. |
| `identity` | Review | Nonblank creator, last editor, company or manager fields. Repeated values count once per field. |
| `properties` | Review | Custom properties in `docProps/custom.xml`. |
| `embedded` | Review | File entries in the standard `embeddings` directories under `word`, `xl` or `ppt`. Embedded packages are never opened recursively. |
| `external` | Review | External relationships other than HTTP, HTTPS or mail hyperlinks. Includes linked images and file links. |
| `macro` | Review | Parts named `vbaProject.bin`. The count says nothing about what the code does. |
| `hiddenNames` | Info | Excel defined names with the hidden flag. Some are created automatically. |
| `customXml` | Info | Parts named `customXml/itemN.xml` where N consists of digits. |
| `hyperlink` | Info | External hyperlink relationships using HTTP, HTTPS or mailto. |

In the browser, positions count from one and include hidden sheets and slides. The first six recorded positions per check are available. Duplicate positions are displayed once. Positions come from package relationships, so a part with no matching parent can contribute to a count without a position.

## Report format

The CLI and browser both support `foliosieve/1`. A minimal example with one completed inspection and one failed input follows.

```json
{
  "schema": "foliosieve/1",
  "files": [
    {
      "file": 1,
      "type": "docx",
      "status": "review",
      "findings": [{ "id": "comments", "level": "review", "count": 1 }]
    },
    { "file": 2, "status": "error", "error": "read" }
  ]
}
```

Files are numbered in input order. A completed inspection has status `review`, `info` or `clear`. An incomplete scan has status `error` and a reason code. The reasons are `unsupported`, `legacy`, `missing`, `invalid`, `limit`, `read` and, in the browser, `timeout` or `worker`. Keep reports private if the counts or file types themselves are sensitive.

## Limits and blind spots

- The inspector expects conventional DOCX, XLSX and PPTX part paths or their macro-enabled counterparts. It supports single-volume ZIP packages with stored or deflated entries and UTF-8 XML or BOM-marked UTF-16. Legacy Office formats, encrypted packages and ZIP64 structures are outside scope.
- Each file is limited to 32 MiB, 4,096 ZIP entries, 12 MiB per XML or relationship part, 48 MiB of these parts combined and 128 XML nesting levels. The browser takes batches of up to ten files and allows 30 seconds per worker. The CLI has no built-in timeout.
- The reader checks selected package relationships, XML structure and checksums of inspected XML. It does not validate the full Office schema or every binary part. Unusual layouts, extensions or damaged packages can cause missed or extra findings.
- Visible wording, image pixels, revision history stored by a cloud service, document content embedded inside other files, calculated visibility and every possible metadata field are outside the checks. External URLs written as plain text or formulas may have no matching relationship.
- A completed scan provides review prompts only. Inspect the copy in your editor and use your organization’s normal review process before disclosure.

For additional manual checks see [Microsoft’s Document Inspector guidance](https://support.microsoft.com/en-us/office/collab-files/remove-hidden-data-and-personal-information-by-inspecting-documents-presentations-or-workbooks).
