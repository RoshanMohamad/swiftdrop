"""Builds the Word version of the submission report: output/SwiftDrop_Submission_Report.docx

Same four deliverables as the PDF (build_submission.py). Sections 1, 3 and 4 are native, editable
Word content generated from the same Markdown sources. Section 2 embeds the design report's pages
as images, because its diagrams are vector drawings that cannot be converted to editable Word shapes
(the editable source of the design is SWIFTDROP_DESIGN_DOCUMENTATION.md).

Run build_submission.py first (this reads its output PDF), then:
    python docs/report/build_submission_docx.py [output-path.docx]
Needs python-docx and PyMuPDF.
"""
from pathlib import Path
import io
import re
import docx
import pymupdf
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[2]
PDF = ROOT / "output/pdf/SwiftDrop_Submission_Report.pdf"
import sys
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "output/SwiftDrop_Submission_Report.docx"
REPO_URL = "https://github.com/RoshanMohamad/swiftdrop"
DESIGN_FIRST_PAGE, DESIGN_PAGES = 7, 40  # position of the design report inside the combined PDF


def read(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf8")


# ------------------------------------------------------------------ low-level helpers
PPR_AFTER_SHD = (
    "w:tabs", "w:suppressAutoHyphens", "w:kinsoku", "w:wordWrap", "w:overflowPunct", "w:topLinePunct",
    "w:autoSpaceDE", "w:autoSpaceDN", "w:bidi", "w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind",
    "w:contextualSpacing", "w:mirrorIndents", "w:suppressOverlap", "w:jc", "w:textDirection",
    "w:textAlignment", "w:textboxTightWrap", "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr",
    "w:pPrChange",
)


def shade(paragraph_properties, fill: str):
    """Paragraph shading, inserted where the schema wants it (Word rejects out-of-order children)."""
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    paragraph_properties.insert_element_before(shd, *PPR_AFTER_SHD)


def add_hyperlink(paragraph, url: str, text: str, size=None):
    rel = paragraph.part.relate_to(url, RT.HYPERLINK, is_external=True)
    link = OxmlElement("w:hyperlink")
    link.set(qn("r:id"), rel)
    run = OxmlElement("w:r")
    props = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "0B4FA8")
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    props.append(color)
    if size:
        sz = OxmlElement("w:sz")
        sz.set(qn("w:val"), str(int(size * 2)))
        props.append(sz)
    props.append(underline)
    run.append(props)
    t = OxmlElement("w:t")
    t.text = text
    t.set(qn("xml:space"), "preserve")
    run.append(t)
    link.append(run)
    paragraph._p.append(link)


TOKEN = re.compile(r"(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))")


def add_inline(paragraph, text: str, size=None, bold=False):
    for part in TOKEN.split(text):
        if not part:
            continue
        if part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            run.font.name = "Consolas"
            run._element.rPr.rFonts.set(qn("w:eastAsia"), "Consolas")
            run.font.size = Pt((size or 10.5) - 1)
            run.bold = bold
        elif part.startswith("**") and part.endswith("**"):
            run = paragraph.add_run(part[2:-2])
            run.bold = True
            if size:
                run.font.size = Pt(size)
        elif part.startswith("["):
            label, url = re.match(r"\[([^\]]+)\]\(([^)]+)\)", part).groups()
            if url.startswith("http"):
                add_hyperlink(paragraph, url, label, size)
            else:  # relative repository links mean nothing in a standalone document
                run = paragraph.add_run(label)
                run.bold = bold
                if size:
                    run.font.size = Pt(size)
        else:
            run = paragraph.add_run(part)
            run.bold = bold
            if size:
                run.font.size = Pt(size)


def set_cell_widths(table, widths):
    for row in table.rows:
        for cell, width in zip(row.cells, widths):
            cell.width = width


def add_table(document, header, rows, text_width_in: float):
    table = document.add_table(rows=1, cols=len(header))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    weights = []
    for col in range(len(header)):
        longest = max([len(header[col])] + [len(r[col]) if col < len(r) else 0 for r in rows])
        weights.append(min(max(longest, 6), 46))
    total = sum(weights)
    widths = [Inches(text_width_in * w / total) for w in weights]
    for cell, label in zip(table.rows[0].cells, header):
        cell.paragraphs[0].paragraph_format.space_after = Pt(0)
        add_inline(cell.paragraphs[0], label, size=8, bold=True)
        tc_pr = cell._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:fill"), "E2E2E2")
        tc_pr.append(shd)
    # repeat the header row on every page
    tr_pr = table.rows[0]._tr.get_or_add_trPr()
    repeat = OxmlElement("w:tblHeader")
    repeat.set(qn("w:val"), "true")
    tr_pr.append(repeat)
    for row in rows:
        cells = table.add_row().cells
        for i, cell in enumerate(cells):
            cell.paragraphs[0].paragraph_format.space_after = Pt(0)
            add_inline(cell.paragraphs[0], row[i] if i < len(row) else "", size=8)
    set_cell_widths(table, widths)
    spacer = document.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)


def add_code(document, lines):
    p = document.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    shade(p._p.get_or_add_pPr(), "F1F1F1")
    for index, line in enumerate(lines):
        run = p.add_run(line)
        run.font.name = "Consolas"
        run.font.size = Pt(8.5)
        if index < len(lines) - 1:
            run.add_break()


# ------------------------------------------------------------------ markdown -> docx
def render_markdown(document, md: str, text_width_in: float, first_h1_page_break=True):
    lines = md.splitlines()
    i = 0
    para: list[str] = []
    seen_h1 = False

    def flush():
        if para:
            p = document.add_paragraph()
            add_inline(p, " ".join(para))
            para.clear()

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if stripped.startswith("```"):
            flush()
            i += 1
            block = []
            while i < len(lines) and not lines[i].strip().startswith("```"):
                block.append(lines[i])
                i += 1
            add_code(document, block)
        elif stripped.startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|[\s:|-]+\|\s*$", lines[i + 1]):
            flush()
            split = lambda row: [c.strip() for c in row.strip().strip("|").split("|")]
            header = split(line)
            i += 2
            body = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                body.append(split(lines[i]))
                i += 1
            add_table(document, header, body, text_width_in)
            continue
        elif re.match(r"^#{1,4} ", stripped):
            flush()
            level = len(stripped) - len(stripped.lstrip("#"))
            heading = document.add_heading(level=level)
            add_inline(heading, stripped[level + 1 :].replace("`", ""))
            if level == 1:
                if seen_h1 or first_h1_page_break:
                    heading.paragraph_format.page_break_before = True
                seen_h1 = True
        elif re.match(r"^(-{3,}|\*{3,})$", stripped):
            flush()
        elif re.match(r"^\s*[-*] ", line):
            flush()
            while i < len(lines) and re.match(r"^\s*[-*] ", lines[i]):
                p = document.add_paragraph(style="List Bullet")
                p.paragraph_format.space_after = Pt(2)
                add_inline(p, re.sub(r"^\s*[-*] ", "", lines[i]))
                i += 1
            continue
        elif re.match(r"^\s*\d+\. ", line):
            flush()
            while i < len(lines) and re.match(r"^\s*\d+\. ", lines[i]):
                number, rest = re.match(r"^\s*(\d+)\. (.*)", lines[i]).groups()
                p = document.add_paragraph()
                p.paragraph_format.left_indent = Inches(0.3)
                p.paragraph_format.first_line_indent = Inches(-0.25)
                p.paragraph_format.space_after = Pt(3)
                p.add_run(f"{number}.  ")
                add_inline(p, rest)
                i += 1
            continue
        elif not stripped:
            flush()
        else:
            para.append(stripped)
        i += 1
    flush()


# ------------------------------------------------------------------ page setup
def add_page_number_footer(section):
    footer = section.footer
    footer.is_linked_to_previous = False
    p = footer.paragraphs[0]
    p.text = ""
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = p.add_run("SwiftDrop submission report   |   page ")
    run.font.size = Pt(8)
    run.font.color.rgb = RGBColor(0x59, 0x59, 0x59)
    field = p.add_run()
    field.font.size = Pt(8)
    for kind, text in (("begin", None), (None, "PAGE"), ("end", None)):
        if kind:
            el = OxmlElement("w:fldChar")
            el.set(qn("w:fldCharType"), kind)
        else:
            el = OxmlElement("w:instrText")
            el.set(qn("xml:space"), "preserve")
            el.text = text
        field._r.append(el)


def new_document():
    document = docx.Document()
    style = document.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(10.5)
    style.paragraph_format.space_after = Pt(6)
    for name, size in (("Heading 1", 18), ("Heading 2", 14), ("Heading 3", 12), ("Heading 4", 11)):
        h = document.styles[name]
        h.font.name = "Calibri"
        h.font.size = Pt(size)
        h.font.color.rgb = RGBColor(0x11, 0x11, 0x11)
    section = document.sections[0]
    section.page_width, section.page_height = Inches(8.27), Inches(11.69)
    section.left_margin = section.right_margin = Inches(0.8)
    section.top_margin = section.bottom_margin = Inches(0.8)
    add_page_number_footer(section)
    return document


def page_break(document):
    document.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def build():
    if not PDF.exists():
        raise SystemExit("Build the PDF first: python docs/report/build_submission.py")
    document = new_document()
    text_width = 8.27 - 1.6

    # ---- cover and contents
    document.add_paragraph().paragraph_format.space_after = Pt(90)
    p = document.add_paragraph()
    r = p.add_run("Group assignment")
    r.font.size = Pt(10)
    r.font.color.rgb = RGBColor(0x55, 0x55, 0x55)
    p = document.add_paragraph()
    r = p.add_run("SwiftDrop")
    r.bold = True
    r.font.size = Pt(34)
    p = document.add_paragraph()
    r = p.add_run("Parcel Delivery & Courier Management System")
    r.bold = True
    r.font.size = Pt(17)
    p = document.add_paragraph()
    r = p.add_run("Submission report")
    r.font.size = Pt(14)
    document.add_paragraph("This single document contains the four required deliverables:")
    for item in (
        "Source code repository link, with setup instructions (Section 1)",
        "Design documentation (Section 2, with an addendum on implementation status, Section 2A)",
        "Test reports and coverage summary (Section 3)",
        "Contribution sheet listing each member's responsibilities (Section 4)",
    ):
        document.add_paragraph(item, style="List Number" if False else "List Bullet")
    p = document.add_paragraph()
    add_inline(p, "**Source code repository:** ")
    add_hyperlink(p, REPO_URL, REPO_URL)
    p = document.add_paragraph()
    add_inline(p, "**Team:** 10 members (see Section 4).   **Date:** 22 November 2026.")
    p = document.add_paragraph()
    r = p.add_run(
        "Use the Navigation Pane (View, Navigation Pane) to jump between sections. "
        "A PDF version of this report with identical content is SwiftDrop_Submission_Report.pdf."
    )
    r.italic = True
    r.font.size = Pt(9)

    # ---- section 1
    render_markdown(document, read("docs/report/section1_setup.md"), text_width)

    # ---- section 2: design documentation page images
    heading = document.add_heading("2. Design documentation", level=1)
    heading.paragraph_format.page_break_before = True
    document.add_paragraph(
        "The design report is reproduced page by page below (40 pages: use cases, ER diagram, architecture, "
        "integration design, sequence diagrams, patterns, security, API conventions and testing). "
        "Its vector diagrams cannot be converted into editable Word shapes, so each page is an image; the editable "
        "source is SWIFTDROP_DESIGN_DOCUMENTATION.md in the repository. The design report keeps its own page "
        "numbers (1 to 40) in the page footer."
    )
    pdf = pymupdf.open(PDF)
    for n in range(DESIGN_PAGES):
        page = pdf[DESIGN_FIRST_PAGE - 1 + n]
        # drop the combined report's own footer strip so the design page appears as authored
        clip = pymupdf.Rect(0, 0, page.rect.width, page.rect.height - 24)
        png = page.get_pixmap(dpi=115, clip=clip)
        jpeg = io.BytesIO(png.tobytes("jpeg", jpg_quality=80))
        p = document.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.page_break_before = True
        p.add_run().add_picture(jpeg, width=Inches(6.5))

    # ---- section 2A: addendum on implementation status
    render_markdown(document, read("docs/report/section2a_addendum.md"), text_width)

    # ---- section 3: tests
    tests_md = (
        read("docs/test-reports/COVERAGE_SUMMARY.md").replace("# SwiftDrop: Coverage Summary", "## 3.1 Coverage summary", 1)
        + "\n"
        + read("docs/test-reports/TEST_REPORT.md").replace("# SwiftDrop: Test Report", "## 3.2 Full test report", 1)
    )
    heading = document.add_heading("3. Test reports and coverage summary", level=1)
    heading.paragraph_format.page_break_before = True
    render_markdown(document, tests_md, text_width, first_h1_page_break=False)

    # ---- section 4: contribution sheet (landscape)
    section = document.add_section(WD_SECTION.NEW_PAGE)
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width, section.page_height = Inches(11.69), Inches(8.27)
    section.left_margin = section.right_margin = Inches(0.6)
    section.top_margin = section.bottom_margin = Inches(0.7)
    add_page_number_footer(section)
    contributions = read("CONTRIBUTIONS.md").replace("# SwiftDrop: Contribution Sheet", "# 4. Contribution sheet", 1)
    render_markdown(document, contributions, 11.69 - 1.2, first_h1_page_break=False)

    document.core_properties.title = "SwiftDrop: Submission Report"
    document.core_properties.subject = f"Source repository: {REPO_URL}"
    document.core_properties.author = "SwiftDrop team"
    OUT.parent.mkdir(parents=True, exist_ok=True)
    document.save(OUT)
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    build()
