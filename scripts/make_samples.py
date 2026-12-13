"""Recreate the three public, fictional examples. Optional maintainer tool.

Use python-docx==1.2.0 openpyxl==3.1.5 python-pptx==1.0.2
"""
import re
from datetime import datetime
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
from xml.etree import ElementTree as ET

from docx import Document
from docx.oxml import OxmlElement
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from pptx import Presentation

HERE = Path(__file__).resolve().parent.parent / "samples"
HERE.mkdir(exist_ok=True)
STAMP = datetime(2026, 1, 1)
CREATOR = "Fictional reviewer"
FIXED = "2026-01-01T00:00:00Z"


def write(office, name):
    stream = BytesIO()
    office.save(stream)
    with ZipFile(stream) as src, ZipFile(HERE / name, "w") as dest:
        for path in sorted(src.namelist()):
            content = src.read(path)
            if path == "docProps/core.xml":
                root = ET.fromstring(content)
                for field in root:
                    key = field.tag.split("}")[-1]
                    if key in ("modified", "created"):
                        field.text = FIXED
                    elif key in ("creator", "lastModifiedBy"):
                        field.text = CREATOR
                    elif key in ("description", "keywords"):
                        field.text = ""
                ET.register_namespace("dcterms", "http://purl.org/dc/terms/")
                content = ET.tostring(root, encoding="utf-8", xml_declaration=True)
            if path == "word/comments.xml":
                content = re.sub(rb'w:date="[^"]+"', b'w:date="' + FIXED.encode() + b'"', content)
            dest.writestr(ZipInfo(path, STAMP.timetuple()[:6]), content, compress_type=ZIP_DEFLATED)


word = Document()
word.add_heading("Field guide for a community garden", level=0)
word.add_paragraph("Example document · All data is fictional")
line = word.add_paragraph()
run = line.add_run("Share the garden map with new volunteers.")
word.add_comment(run, text="Confirm the opening hours before sharing.", author=CREATOR, initials="FR")
hidden = word.add_paragraph().add_run("Draft note for editors only.")
hidden._r.get_or_add_rPr().append(OxmlElement("w:vanish"))
write(word, "Garden-guide.docx")

book = Workbook()
sheet = book.active
sheet.title = "Workshop"
sheet.append(["Activity", "Visitors", "Internal estimate"])
sheet.append(["Seed exchange", 12, 16])
sheet.append(["Draft session", 8, 10])
sheet.append(["Open garden", 20, 25])
for cell in sheet[1]:
    cell.font = Font(bold=True, color="FFFFFF")
    cell.fill = PatternFill("solid", fgColor="116451")
for key in "ABC":
    sheet.column_dimensions[key].width = 24
sheet.row_dimensions[3].hidden = True
sheet.column_dimensions["C"].hidden = True
private = book.create_sheet("Draft costs")
private.append(["Example budget", 500])
private.sheet_state = "veryHidden"
write(book, "Workshop-plan.xlsx")

slides = Presentation()
for i, title in enumerate(("Open garden day", "Backup plan")):
    slide = slides.slides.add_slide(slides.slide_layouts[0])
    slide.shapes.title.text = title
    slide.placeholders[1].text = "Fictional training example"
    if i == 0:
        slide.notes_slide.notes_text_frame.text = "Ask the group about their favorite plants."
    else:
        slide._element.set("show", "0")
write(slides, "Open-day.pptx")
