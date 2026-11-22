"""Builds the single submission report: output/pdf/SwiftDrop_Submission_Report.pdf

Combines the four assignment deliverables in one PDF:
  1. Source code repository link and setup instructions
  2. Design documentation (the existing corrected PDF, with its Appendix A page re-rendered
     so it carries the real member names and registration numbers)
  3. Test reports and coverage summary (docs/test-reports/*.md)
  4. Contribution sheet (CONTRIBUTIONS.md)

Needs only PyMuPDF:  python docs/report/build_submission.py
"""
from pathlib import Path
import html
import io
import re
import pymupdf

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output/pdf/SwiftDrop_Submission_Report.pdf"
DESIGN_PDF = ROOT / "output/pdf/SwiftDrop_Design_Report_Corrected.pdf"
REPO_URL = "https://github.com/RoshanMohamad/swiftdrop"
A4 = pymupdf.paper_rect("a4")
A4_LANDSCAPE = pymupdf.paper_rect("a4-l")

CSS = """
body { font-family: serif; font-size: 10.2pt; line-height: 1.32; color: #111; }
h1 { font-family: sans-serif; font-size: 17pt; margin: 0 0 8pt 0; }
h2 { font-family: sans-serif; font-size: 13pt; margin: 14pt 0 5pt 0; }
h3 { font-family: sans-serif; font-size: 11pt; margin: 11pt 0 4pt 0; }
h4 { font-family: sans-serif; font-size: 10pt; margin: 9pt 0 3pt 0; }
p { margin: 0 0 6pt 0; }
li { margin: 0 0 2pt 0; }
code { font-family: monospace; font-size: 8.6pt; background-color: #eeeeee; }
pre { font-family: monospace; font-size: 8.4pt; background-color: #f1f1f1; padding: 4pt; margin: 0 0 7pt 0; }
table { border-collapse: collapse; width: 100%; margin: 0 0 8pt 0; }
th { font-family: sans-serif; font-size: 8pt; background-color: #e2e2e2; border: 0.5pt solid #777; padding: 2.5pt; text-align: left; }
td { font-size: 8pt; border: 0.5pt solid #999; padding: 2.5pt; vertical-align: top; }
a { color: #0b4fa8; }
hr { border: 0; border-top: 0.5pt solid #999; }
.small { font-size: 8.5pt; color: #333; }
"""


# ---------------------------------------------------------------- markdown -> html
def inline(text: str) -> str:
    text = html.escape(text, quote=False)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", text)

    def link(match):
        label, url = match.group(1), match.group(2)
        if url.startswith("http"):
            return f'<a href="{url}">{label}</a>'
        return label  # relative repository links are meaningless inside a PDF

    return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, text)


def md_to_html(md: str) -> str:
    out, lines, i = [], md.splitlines(), 0
    para: list[str] = []

    def flush():
        if para:
            out.append("<p>" + inline(" ".join(para)) + "</p>")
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
            out.append("<pre>" + html.escape("\n".join(block), quote=False) + "</pre>")
        elif stripped.startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|[\s:|-]+\|\s*$", lines[i + 1]):
            flush()
            split = lambda row: [c.strip() for c in row.strip().strip("|").split("|")]
            head = split(line)
            i += 2
            body = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                body.append(split(lines[i]))
                i += 1
            rows = "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in body)
            out.append("<table><tr>" + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr>" + rows + "</table>")
            continue
        elif re.match(r"^#{1,4} ", stripped):
            flush()
            level = len(stripped) - len(stripped.lstrip("#"))
            out.append(f"<h{level}>{inline(stripped[level + 1:])}</h{level}>")
        elif re.match(r"^(-{3,}|\*{3,})$", stripped):
            flush()
            out.append("<hr>")
        elif re.match(r"^([-*]|\d+\.) ", stripped):
            flush()
            ordered = bool(re.match(r"^\d+\. ", stripped))
            items = []
            while i < len(lines) and re.match(r"^\s*([-*]|\d+\.) ", lines[i]):
                items.append(re.sub(r"^\s*([-*]|\d+\.) ", "", lines[i]))
                i += 1
            tag = "ol" if ordered else "ul"
            out.append(f"<{tag}>" + "".join(f"<li>{inline(t)}</li>" for t in items) + f"</{tag}>")
            continue
        elif not stripped:
            flush()
        else:
            para.append(stripped)
        i += 1
    flush()
    return "\n".join(out)


# ---------------------------------------------------------------- html -> pdf
def story_pdf(body_html: str, page=A4, margins=(54, 62, 54, 62)) -> pymupdf.Document:
    story = pymupdf.Story(html=f"<body>{body_html}</body>", user_css=CSS)
    where = page + (margins[0], margins[1], -margins[2], -margins[3])

    def rectfn(_rect_num, _filled):
        return page, where, None

    # Builds the pages and keeps clickable links (the repository URL).
    return story.write_with_links(rectfn)


def read(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf8")


# ---------------------------------------------------------------- sections
COVER = f"""
<div style="margin-top: 150pt">
<p class="small">Group assignment</p>
<h1 style="font-size: 30pt; margin-bottom: 4pt">SwiftDrop</h1>
<h2 style="font-size: 16pt; margin-top: 0">Parcel Delivery &amp; Courier Management System</h2>
<h2 style="font-size: 13pt">Submission report</h2>
<hr>
<p>This single document contains the four required deliverables:</p>
<ol>
<li>Source code repository link, with setup instructions (Section 1)</li>
<li>Design documentation (Section 2)</li>
<li>Test reports and coverage summary (Section 3)</li>
<li>Contribution sheet listing each member's responsibilities (Section 4)</li>
</ol>
<p><b>Source code repository:</b><br><a href="{REPO_URL}">{REPO_URL}</a></p>
<p><b>Team:</b> 10 members (see Section 4). <b>Date:</b> 22 November 2026.</p>
</div>
"""

REPO_SECTION = md_to_html(read("docs/report/section1_setup.md"))


SECTION_TITLES = [
    ("1. Source code repository and setup", 1),
]


def divider(number: int, title: str, subtitle: str) -> pymupdf.Document:
    return story_pdf(
        f'<div style="margin-top: 240pt"><p class="small">Section {number}</p>'
        f'<h1 style="font-size: 26pt">{html.escape(title)}</h1><p>{html.escape(subtitle)}</p></div>'
    )


def appendix_a_page() -> pymupdf.Document:
    """Replacement for page 40 of the design PDF, which had blank name and registration columns."""
    rows = [
        ("1", "Umair", "235113U", "M01 Identity and access: JWT, Google OAuth, RBAC, user administration", "2, 7.4, 9.1-9.2"),
        ("2", "Abdhullah", "234001R", "M02 Merchant platform: registration and approval, API clients, merchant orders", "3.2, 7.2, 9.3"),
        ("3", "Umar Ali", "235006U", "M03 Pricing strategies, zones, quotes, reports, AI assistant", "7.1, 8, 12.2"),
        ("4", "Ahamed MSN", "235005P", "M04 Customer booking, parcel records, receipts", "3.1, 7.1"),
        ("5", "Shazan", "234195L", "M05 Parcel lifecycle, state machine, public tracking", "4, 7.5"),
        ("6", "Noora", "234147T", "M06 Dispatch, courier capacity, dispatcher console", "3.4, 7.6"),
        ("7", "Muzny", "234133X", "M07 Courier job flow and offline PWA", "3.3"),
        ("8", "Roshan", "234183A", "M08 Outbox relay, RabbitMQ topology, webhook delivery", "6, 7.3, 7.7"),
        ("9", "Akeel", "234012C", "M09 Notification service and real-time gateway", "6, 6.6"),
        ("10", "Chamoth", "235022N", "M10 Platform kernel, web foundation, DevOps", "5, 10, 11, 12.1"),
    ]
    table = "".join("<tr>" + "".join(f"<td>{html.escape(c)}</td>" for c in r) + "</tr>" for r in rows)
    body = (
        '<h1 style="font-size: 15pt">Appendix A: Contribution Sheet</h1>'
        "<p>Table 14 summarises the contribution areas and corresponding report sections for the ten-member team. "
        "Each member owns one vertical slice, matching the contribution sheet in Section 4.</p>"
        '<p class="small" style="text-align:center"><i>Table 14: Contribution sheet</i></p>'
        "<table><tr><th>#</th><th>Member name</th><th>Reg. no.</th><th>Main responsibility</th><th>Report sections</th></tr>"
        + table
        + "</table>"
    )
    return story_pdf(body, margins=(54, 56, 54, 56))


def build() -> None:
    parts: list[tuple[str, pymupdf.Document]] = []
    parts.append(("Cover", story_pdf(COVER)))
    parts.append(("Divider 1", divider(1, "Source code repository and setup", "Repository link, prerequisites, setup steps and demo accounts")))
    parts.append(("1. Source code repository and setup", story_pdf(REPO_SECTION)))
    parts.append(("Divider 2", divider(2, "Design documentation", "Use cases, ER diagram, architecture, integration design, sequence diagrams, patterns and security")))

    design = pymupdf.open(DESIGN_PDF)
    assert len(design) == 40, f"expected the 40-page design report, found {len(design)} pages"
    design.delete_page(39)  # the blank-name Appendix A page
    design.insert_pdf(appendix_a_page())
    parts.append(("2. Design documentation", design))

    parts.append(("Divider 3", divider(3, "Test reports and coverage summary", "Results of the 22 November 2026 test run, per-workspace line coverage and the live end-to-end checks")))
    tests_html = (
        "<h1>3. Test reports and coverage summary</h1>"
        + md_to_html(read("docs/test-reports/COVERAGE_SUMMARY.md").replace("# SwiftDrop: Coverage Summary", "## 3.1 Coverage summary", 1))
        + "<hr>"
        + md_to_html(read("docs/test-reports/TEST_REPORT.md").replace("# SwiftDrop: Test Report", "## 3.2 Full test report", 1))
    )
    parts.append(("3. Test reports and coverage summary", story_pdf(tests_html)))

    parts.append(("Divider 4", divider(4, "Contribution sheet", "Each member's responsibilities, branch and registration number")))
    contributions = md_to_html(read("CONTRIBUTIONS.md").replace("# SwiftDrop: Contribution Sheet", "# 4. Contribution sheet", 1))
    parts.append(("4. Contribution sheet", story_pdf(contributions, page=A4_LANDSCAPE, margins=(40, 50, 40, 50))))

    # assemble, remembering where each section starts
    final = pymupdf.open()
    starts: dict[str, int] = {}
    for name, doc in parts:
        starts[name] = len(final) + 1
        final.insert_pdf(doc)

    contents = story_pdf(
        "<h1>Contents</h1><table>"
        + "".join(
            f"<tr><td>{html.escape(t)}</td><td>{starts[t] + 1}</td></tr>"
            for t in [
                "1. Source code repository and setup",
                "2. Design documentation",
                "3. Test reports and coverage summary",
                "4. Contribution sheet",
            ]
        )
        + "</table><p class='small'>Page numbers refer to this combined report. The design documentation keeps its own page numbers (1 to 40) in its footer.</p>"
    )
    final.insert_pdf(contents, start_at=1)  # right after the cover; shifts later sections by one page

    toc = []
    for title in [
        "1. Source code repository and setup",
        "2. Design documentation",
        "3. Test reports and coverage summary",
        "4. Contribution sheet",
    ]:
        toc.append([1, title, starts[title] + 1])
    # keep the design report's own outline, nested under section 2
    design_offset = starts["2. Design documentation"] + 1
    for level, title, page in pymupdf.open(DESIGN_PDF).get_toc():
        if page >= 1:
            toc.append([level + 1, title, page + design_offset - 1])
    toc.insert(0, [1, "Cover and contents", 1])
    final.set_toc(toc)

    total = len(final)
    for number, page in enumerate(final, start=1):
        page.insert_text(
            (54 if page.rect.width < 700 else 40, page.rect.height - 14),
            f"SwiftDrop submission report   |   page {number} of {total}",
            fontsize=7,
            fontname="helv",
            color=(0.35, 0.35, 0.35),
        )
    final.set_metadata({"title": "SwiftDrop: Submission Report", "subject": f"Source repository: {REPO_URL}"})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    final.save(OUT, garbage=3, deflate=True)
    print(f"wrote {OUT} ({total} pages)")
    for name, start in starts.items():
        print(f"  {name}: page {start + 1}")


if __name__ == "__main__":
    build()
