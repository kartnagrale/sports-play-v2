from pathlib import Path
from datetime import date
import argparse
import html

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch, mm
from reportlab.platypus import (
    BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, PageBreak,
    Image, Table, TableStyle, KeepTogether, HRFlowable
)
from reportlab.lib.utils import ImageReader
from PIL import Image as PILImage
from docx import Document as WordDocument
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Mm, Pt, RGBColor

ROOT = Path.cwd()
SCREEN_DIR = ROOT / "docs" / "architecture" / "assets" / "sports-play-guide" / "screens"
OUT_DIR = ROOT / "output" / "pdf"
OUT_DIR.mkdir(parents=True, exist_ok=True)
OUT = OUT_DIR / "Sports-Play-Platform-Complete-User-Guide.pdf"
DOCX_OUT = ROOT / "docs" / "architecture" / "Sports-Play-Platform-Complete-User-Guide.docx"

parser = argparse.ArgumentParser(description="Build the Sports-Play complete user guide.")
parser.add_argument("--format", choices=("docx", "pdf", "both"), default="docx")
parser.add_argument("--docx-out", type=Path, default=DOCX_OUT)
parser.add_argument("--pdf-out", type=Path, default=OUT)
ARGS = parser.parse_args()

PAGE_W, PAGE_H = A4
MARGIN_X = 15 * mm
MARGIN_TOP = 15 * mm
MARGIN_BOTTOM = 15 * mm

INK = colors.HexColor("#15181D")
MUTED = colors.HexColor("#59616D")
LIME = colors.HexColor("#86B300")
LIME_DARK = colors.HexColor("#557400")
CYAN = colors.HexColor("#0F778A")
PALE = colors.HexColor("#F4F6F1")
LINE = colors.HexColor("#D9DED2")
WARN = colors.HexColor("#9A5B00")
WHITE = colors.white

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="CoverKicker", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=10, leading=13, textColor=LIME_DARK, spaceAfter=10, uppercase=True))
styles.add(ParagraphStyle(name="CoverTitle", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=34, leading=38, textColor=INK, alignment=TA_LEFT, spaceAfter=14))
styles.add(ParagraphStyle(name="CoverSub", parent=styles["Normal"], fontName="Helvetica", fontSize=13, leading=19, textColor=MUTED, spaceAfter=12))
styles.add(ParagraphStyle(name="H1x", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=22, leading=26, textColor=INK, spaceAfter=8))
styles.add(ParagraphStyle(name="H2x", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=14, leading=18, textColor=INK, spaceBefore=8, spaceAfter=5))
styles.add(ParagraphStyle(name="H3x", parent=styles["Heading3"], fontName="Helvetica-Bold", fontSize=10, leading=13, textColor=LIME_DARK, spaceBefore=5, spaceAfter=3))
styles.add(ParagraphStyle(name="BodyX", parent=styles["BodyText"], fontName="Helvetica", fontSize=9, leading=13, textColor=INK, spaceAfter=5))
styles.add(ParagraphStyle(name="SmallX", parent=styles["BodyText"], fontName="Helvetica", fontSize=7.7, leading=10.5, textColor=MUTED))
styles.add(ParagraphStyle(name="TinyX", parent=styles["BodyText"], fontName="Helvetica", fontSize=6.8, leading=9, textColor=MUTED))
styles.add(ParagraphStyle(name="BulletX", parent=styles["BodyText"], fontName="Helvetica", fontSize=8.5, leading=12, leftIndent=11, firstLineIndent=-7, bulletIndent=0, textColor=INK, spaceAfter=3))
styles.add(ParagraphStyle(name="TableHead", parent=styles["BodyText"], fontName="Helvetica-Bold", fontSize=7.2, leading=9, textColor=WHITE))
styles.add(ParagraphStyle(name="TableBody", parent=styles["BodyText"], fontName="Helvetica", fontSize=7.1, leading=9.3, textColor=INK))
styles.add(ParagraphStyle(name="TableKey", parent=styles["BodyText"], fontName="Helvetica-Bold", fontSize=7.1, leading=9.3, textColor=INK))
styles.add(ParagraphStyle(name="Callout", parent=styles["BodyText"], fontName="Helvetica-Bold", fontSize=8.5, leading=12, textColor=WARN, backColor=colors.HexColor("#FFF7E7"), borderColor=colors.HexColor("#E8C98E"), borderWidth=0.6, borderPadding=7, spaceBefore=5, spaceAfter=7))


def esc(text):
    return str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class GuideDoc(BaseDocTemplate):
    def __init__(self, filename):
        super().__init__(filename, pagesize=A4, rightMargin=MARGIN_X, leftMargin=MARGIN_X,
                         topMargin=MARGIN_TOP, bottomMargin=MARGIN_BOTTOM,
                         title="Sports-Play Platform Complete User Guide",
                         author="OpenAI Codex")
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="normal")
        self.addPageTemplates(PageTemplate(id="guide", frames=frame, onPage=self._decorate))

    def _decorate(self, canvas, doc):
        canvas.saveState()
        canvas.setFillColor(INK)
        canvas.rect(0, PAGE_H - 8 * mm, PAGE_W, 8 * mm, fill=1, stroke=0)
        canvas.setFillColor(colors.HexColor("#D3FF24"))
        canvas.setFont("Helvetica-Bold", 8)
        canvas.drawString(MARGIN_X, PAGE_H - 5.4 * mm, "SPORTS-PLAY PLATFORM")
        canvas.setFillColor(MUTED)
        canvas.setFont("Helvetica", 7)
        canvas.drawString(MARGIN_X, 7 * mm, "Complete user guide - roles, screens, fields, and championship lifecycle")
        canvas.drawRightString(PAGE_W - MARGIN_X, 7 * mm, f"Page {doc.page}")
        canvas.restoreState()


story = []


def p(text, style="BodyX"):
    story.append(Paragraph(esc(text), styles[style]))


def bullet(text):
    story.append(Paragraph("- " + esc(text), styles["BulletX"]))


def h1(text):
    story.append(Paragraph(esc(text), styles["H1x"]))


def h2(text):
    story.append(Paragraph(esc(text), styles["H2x"]))


def callout(text):
    story.append(Paragraph(esc(text), styles["Callout"]))


def table(rows, widths=None, header=True):
    converted = []
    for i, row in enumerate(rows):
        converted.append([
            Paragraph(esc(cell), styles["TableHead" if header and i == 0 else ("TableKey" if j == 0 else "TableBody")])
            for j, cell in enumerate(row)
        ])
    t = Table(converted, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
    ts = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.35, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("BACKGROUND", (0, 1 if header else 0), (-1, -1), colors.white),
        ("ROWBACKGROUNDS", (0, 1 if header else 0), (-1, -1), [colors.white, PALE]),
    ]
    if header:
        ts += [("BACKGROUND", (0, 0), (-1, 0), INK)]
    t.setStyle(TableStyle(ts))
    story.append(t)
    story.append(Spacer(1, 6))


def screenshot(name, caption=None, max_h=103 * mm):
    path = SCREEN_DIR / f"{name}.png"
    if not path.exists():
        return
    with PILImage.open(path) as im:
        w, h = im.size
    max_w = PAGE_W - 2 * MARGIN_X
    scale = min(max_w / w, max_h / h)
    img = Image(str(path), width=w * scale, height=h * scale)
    img.hAlign = "CENTER"
    story.append(img)
    if caption:
        story.append(Paragraph(esc(caption), styles["TinyX"]))
    story.append(Spacer(1, 5))


def screen(title, route, roles, shot, purpose, fields, actions=None, cautions=None, shot_caption=None):
    story.append(PageBreak())
    h1(title)
    p(f"Route: {route} | Primary access: {roles}", "SmallX")
    screenshot(shot, shot_caption or "Captured from the local Sports-Play instance using seeded demonstration data.")
    h2("What this screen is for")
    p(purpose)
    if fields:
        h2("Field and display reference")
        table([["Field / area", "Meaning and use"]] + [[a, b] for a, b in fields], [47 * mm, 128 * mm])
    if actions:
        h2("Main actions")
        for a in actions:
            bullet(a)
    if cautions:
        callout(cautions)


def _set_word_font(run, name="Aptos", size=None, bold=None, color="000000"):
    run.font.name = name
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), name)
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), name)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    run.font.color.rgb = RGBColor.from_string(color)


def _set_cell_margins(cell, top=90, start=110, bottom=90, end=110):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcMar = tcPr.first_child_found_in("w:tcMar")
    if tcMar is None:
        tcMar = OxmlElement("w:tcMar")
        tcPr.append(tcMar)
    for edge, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tcMar.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            tcMar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def _shade_cell(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = tcPr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tcPr.append(shd)
    shd.set(qn("w:fill"), fill)


def _set_cell_borders(cell, color="D9D9D9", size="6"):
    tcPr = cell._tc.get_or_add_tcPr()
    borders = tcPr.first_child_found_in("w:tcBorders")
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tcPr.append(borders)
    for edge in ("top", "start", "bottom", "end", "insideH", "insideV"):
        node = borders.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            borders.append(node)
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), size)
        node.set(qn("w:color"), color)


def _repeat_table_header(row):
    trPr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    trPr.append(tbl_header)


def _prevent_row_split(row):
    trPr = row._tr.get_or_add_trPr()
    cant_split = OxmlElement("w:cantSplit")
    trPr.append(cant_split)


def _remove_table_borders(table):
    tblPr = table._tbl.tblPr
    borders = tblPr.first_child_found_in("w:tblBorders")
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tblPr.append(borders)
    for edge in ("top", "start", "bottom", "end", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "nil")
        borders.append(node)


def _add_field(paragraph, instruction, display_text=""):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {instruction} "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = display_text
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend((begin, instr, separate, text, end))
    return run


def _enable_field_updates(doc):
    settings = doc.settings._element
    update = settings.find(qn("w:updateFields"))
    if update is None:
        update = OxmlElement("w:updateFields")
        settings.insert(0, update)
    update.set(qn("w:val"), "true")


def _configure_word_styles(doc):
    styles = doc.styles
    palette = {
        "ink": "15181D",
        "muted": "59616D",
        "lime": "557400",
        "warning": "9A5B00",
    }

    normal = styles["Normal"]
    normal.font.name = "Aptos"
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Aptos")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Aptos")
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = RGBColor.from_string(palette["ink"])
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.08

    style_specs = {
        "Title": (28, True, palette["ink"], 0, 12),
        "Subtitle": (13, False, palette["muted"], 0, 14),
        "Heading 1": (20, True, palette["ink"], 14, 7),
        "Heading 2": (14, True, palette["ink"], 10, 5),
        "Heading 3": (10.5, True, palette["lime"], 7, 3),
        "Caption": (8.5, False, palette["muted"], 2, 7),
    }
    for name, (size, bold, color, before, after) in style_specs.items():
        style = styles[name]
        style.font.name = "Aptos"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Aptos")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Aptos")
        style.font.size = Pt(size)
        style.font.bold = bold
        style.font.color.rgb = RGBColor.from_string(color)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = name.startswith("Heading")
    styles["Title"].paragraph_format.keep_with_next = True

    custom = {
        "Guide Kicker": (9, True, palette["lime"]),
        "Guide Small": (8.5, False, palette["muted"]),
        "Guide Warning": (9.5, True, palette["warning"]),
        "Guide Table Text": (8.3, False, palette["ink"]),
        "Guide Table Header": (8.3, True, "FFFFFF"),
        "Guide TOC Heading": (20, True, palette["ink"]),
    }
    for name, (size, bold, color) in custom.items():
        if name not in styles:
            styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
        style = styles[name]
        style.font.name = "Aptos"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Aptos")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Aptos")
        style.font.size = Pt(size)
        style.font.bold = bold
        style.font.color.rgb = RGBColor.from_string(color)
        style.paragraph_format.space_after = Pt(5)
    styles["Guide Warning"].paragraph_format.keep_together = True
    styles["Guide TOC Heading"].paragraph_format.space_after = Pt(12)


def _configure_word_page(doc):
    section = doc.sections[0]
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    section.top_margin = Mm(17)
    section.bottom_margin = Mm(17)
    section.left_margin = Mm(16)
    section.right_margin = Mm(16)
    section.header_distance = Mm(7)
    section.footer_distance = Mm(7)
    section.different_first_page_header_footer = True

    header = section.header
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
    hp.paragraph_format.space_after = Pt(0)
    hr = hp.add_run("SPORTS-PLAY PLATFORM   |   Complete User Guide")
    _set_word_font(hr, size=8, bold=True, color="15181D")

    footer = section.footer
    fp = footer.paragraphs[0]
    fp._element.getparent().remove(fp._element)
    ft = footer.add_table(rows=1, cols=2, width=Mm(178))
    ft.alignment = WD_TABLE_ALIGNMENT.CENTER
    ft.columns[0].width = Mm(142)
    ft.columns[1].width = Mm(36)
    _remove_table_borders(ft)
    left = ft.cell(0, 0).paragraphs[0]
    left.alignment = WD_ALIGN_PARAGRAPH.LEFT
    lr = left.add_run("feature/multi-portal   |   Version 1.0")
    _set_word_font(lr, size=8, color="59616D")
    right = ft.cell(0, 1).paragraphs[0]
    right.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    rr = right.add_run("Page ")
    _set_word_font(rr, size=8, color="59616D")
    page_run = _add_field(right, "PAGE", "1")
    _set_word_font(page_run, size=8, color="59616D")


def _reportlab_text(value):
    if isinstance(value, Paragraph):
        return html.unescape(value.getPlainText()).strip()
    return html.unescape(str(value)).strip()


def _add_word_paragraph(doc, item, state):
    style_name = getattr(getattr(item, "style", None), "name", "BodyX")
    text = _reportlab_text(item)
    mapping = {
        "CoverKicker": "Guide Kicker",
        "CoverTitle": "Title",
        "CoverSub": "Subtitle",
        "H1x": "Heading 1",
        "H2x": "Heading 2",
        "H3x": "Heading 3",
        "BodyX": "Normal",
        "SmallX": "Guide Small",
        "TinyX": "Caption",
        "BulletX": "List Bullet",
        "Callout": "Guide Warning",
    }
    word_style = mapping.get(style_name, "Normal")
    if style_name == "CoverTitle":
        text = "SPORTS-PLAY PLATFORM\nComplete User Guide"
    if style_name == "BulletX" and text.startswith("- "):
        text = text[2:]
    if style_name == "TinyX" and state.get("caption_number"):
        text = f"Figure {state['caption_number']} - {text}"
        state["caption_number"] = None
    p = doc.add_paragraph(style=word_style)
    if style_name in ("CoverKicker", "CoverTitle", "CoverSub"):
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    if style_name == "TinyX":
        p.paragraph_format.keep_with_next = False
    if style_name == "Callout" and not text.lower().startswith(("important", "warning", "note")):
        lead = p.add_run("Important: ")
        lead.bold = True
    for index, part in enumerate(text.split("\n")):
        if index:
            p.add_run().add_break()
        p.add_run(part)
    return p


def _add_word_table(doc, item):
    values = item._cellvalues
    rows = len(values)
    cols = max(len(row) for row in values)
    table = doc.add_table(rows=rows, cols=cols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    widths = [float(w or 1) for w in (item._colWidths or [1] * cols)]
    total = sum(widths) or 1
    usable_inches = 6.9
    word_widths = [Inches(usable_inches * w / total) for w in widths]
    for c, width in enumerate(word_widths):
        for cell in table.columns[c].cells:
            cell.width = width
    for r, source_row in enumerate(values):
        row = table.rows[r]
        _prevent_row_split(row)
        if r == 0:
            _repeat_table_header(row)
        for c in range(cols):
            cell = row.cells[c]
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            _set_cell_margins(cell)
            _set_cell_borders(cell)
            _shade_cell(cell, "15181D" if r == 0 else ("F4F6F1" if r % 2 == 0 else "FFFFFF"))
            p = cell.paragraphs[0]
            p.style = doc.styles["Guide Table Header" if r == 0 else "Guide Table Text"]
            p.paragraph_format.space_after = Pt(0)
            text = _reportlab_text(source_row[c]) if c < len(source_row) else ""
            run = p.add_run(text)
            _set_word_font(run, size=8.3, bold=(r == 0 or (c == 0 and rows <= 12)), color="FFFFFF" if r == 0 else "15181D")
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)
    return table


def _add_word_image(doc, item, state):
    path = Path(getattr(item, "filename", getattr(item, "_file", "")))
    width_inches = min(float(getattr(item, "drawWidth", 470)) / 72.0, 6.9)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    shape = p.add_run().add_picture(str(path), width=Inches(width_inches))
    state["figure_count"] += 1
    state["caption_number"] = state["figure_count"]
    try:
        cNvPr = shape._inline.graphic.graphicData.pic.nvPicPr.cNvPr
        cNvPr.set("descr", f"Sports-Play guide image: {path.stem}")
    except Exception:
        pass
    return p


def _add_word_toc(doc):
    heading = doc.add_paragraph("Table of Contents", style="Guide TOC Heading")
    heading.paragraph_format.keep_with_next = True
    toc = doc.add_paragraph()
    toc.paragraph_format.space_after = Pt(8)
    _add_field(toc, 'TOC \\o "1-3" \\h \\z \\u', "The table of contents will refresh when this document opens in Microsoft Word.")
    note = doc.add_paragraph("If page numbers do not refresh automatically, press Ctrl+A and then F9 in Microsoft Word.", style="Guide Small")
    note.paragraph_format.space_after = Pt(0)


def build_word_guide(flowables, output_path):
    doc = WordDocument()
    _configure_word_styles(doc)
    _configure_word_page(doc)
    _enable_field_updates(doc)
    doc.core_properties.title = "Sports-Play Platform Complete User Guide"
    doc.core_properties.subject = "End-to-end championship administration, auction, match management, and tournament operations"
    doc.core_properties.author = "Sports-Play Platform"
    doc.core_properties.keywords = "Sports-Play, cricket, badminton, championship, auction, match management"
    doc.core_properties.comments = "Generated from the repository guide source on feature/multi-portal."

    state = {"toc_added": False, "figure_count": 0, "caption_number": None}

    def add_item(item):
        if isinstance(item, KeepTogether):
            for child in item._content:
                add_item(child)
            return
        if isinstance(item, PageBreak):
            if not state["toc_added"]:
                doc.add_page_break()
                _add_word_toc(doc)
                doc.add_page_break()
                state["toc_added"] = True
            else:
                doc.add_page_break()
            return
        if isinstance(item, Spacer):
            if doc.paragraphs:
                current = doc.paragraphs[-1].paragraph_format.space_after or Pt(0)
                doc.paragraphs[-1].paragraph_format.space_after = max(current, Pt(min(float(item.height), 24)))
            return
        if isinstance(item, Paragraph):
            _add_word_paragraph(doc, item, state)
            return
        if isinstance(item, Table):
            _add_word_table(doc, item)
            return
        if isinstance(item, Image):
            _add_word_image(doc, item, state)
            return
        raise TypeError(f"Unsupported guide flowable: {type(item)!r}")

    for flowable in flowables:
        add_item(flowable)

    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(output_path)
    return output_path


# Cover
story.append(Spacer(1, 18 * mm))
story.append(Paragraph("OPERATIONS AND USER HANDBOOK", styles["CoverKicker"]))
story.append(Paragraph("Sports-Play Platform<br/>Complete User Guide", styles["CoverTitle"]))
story.append(Paragraph("End-to-End Championship Administration, Auction, Match Management &amp; Tournament Operations", styles["CoverSub"]))
story.append(Paragraph("A screen-by-screen reference for platform administrators, championship administrators, team captains, players, and spectators. It explains the operational fields and the complete championship procedure from platform setup through closeout.", styles["BodyX"]))
story.append(Spacer(1, 8 * mm))
screenshot("05-dashboard", "Representative championship-admin dashboard.", max_h=92 * mm)
story.append(Spacer(1, 5 * mm))
table([
    ["Guide scope", "Coverage"],
    ["Platform", "PlayNeml / Sports-Play multi-sport championship and auction platform"],
    ["Supported sports", "Cricket and badminton, with configuration foundations for additional sports"],
    ["Screens", "Public access, super-admin, championship-admin, captain, viewer, competition, scoring, and analytics"],
    ["Workflow", "Creation through configuration, auction, squad lock, league, playoffs, final, and completion"],
    ["Document version", "1.0"],
    ["Repository branch", "feature/multi-portal at consolidated baseline 1e230cb"],
    ["Repository", "https://github.com/kartnagrale/sports-play-v2.git"],
    ["Prepared", date.today().isoformat()],
], [42 * mm, 133 * mm])

story.append(PageBreak())
h1("1. Platform overview")
p("Sports-Play is a multi-tenant, sport-agnostic platform for creating isolated championship workspaces, provisioning role-based users, running live player auctions, validating squads, generating fixtures, scoring matches, and publishing standings and analytics. Each championship has its own teams, players, auction, match records, access roles, and viewer room.")
h2("The four user experiences")
table([
    ["Role", "Scope", "Typical responsibilities"],
    ["Super Admin", "Global platform", "Launch championships, provision the first championship administrator, view the championship portfolio."],
    ["Championship Admin", "One assigned championship", "Configure policies, create teams/captains, register players, operate auction, approve squads, generate competition, score/correct matches."],
    ["Team Captain", "One assigned team", "Bid only for the assigned team, review team data, confirm the final squad, follow matches and analytics."],
    ["Spectator", "One viewer room", "Read-only access to dashboard, auction, teams, fixtures, scores, announcements, and analytics."],
], [30 * mm, 39 * mm, 106 * mm])
h2("Role and permission matrix")
table([
    ["Feature", "Super Admin", "Championship Admin", "Team Captain", "Player / Public"],
    ["Championship portfolio and launch", "Create and open", "No", "No", "No"],
    ["Championship and sport configuration", "No", "Create versions and validate", "Read permitted state", "Read-only where published"],
    ["Teams and captain accounts", "No", "Create and manage", "View assigned team", "Read-only where published"],
    ["Player registration and approval", "No", "Create, edit, order, and validate", "Read where mapped", "No self-service player portal"],
    ["Auction", "No", "Operate and correct", "Bid for assigned team", "Viewer room is read-only"],
    ["Squad confirmation", "No", "Approve and lock", "Confirm assigned squad", "No"],
    ["Fixtures, scoring, and results", "No", "Generate, score, and correct", "Read", "Read-only where published"],
    ["Standings and analytics", "Portfolio summary", "Full championship view", "Read", "Read-only where published"],
], [52 * mm, 27 * mm, 39 * mm, 29 * mm, 28 * mm])
h2("Typical workflow by role")
table([
    ["Role", "Typical workflow"],
    ["Super Admin", "Launch the championship, create its first administrator, secure the issued credentials, and open the championship context from the portfolio."],
    ["Championship Admin", "Configure the championship, create teams and captains, register players, operate the auction, lock squads, generate fixtures, score matches, complete playoffs, and close the event."],
    ["Team Captain", "Sign in, bid only for the assigned team, monitor budget and roster rules, review the purchased squad, confirm it, and follow fixtures and analytics."],
    ["Spectator", "Join with the room code and passcode when required, then follow the published dashboard, auction, teams, scores, fixtures, and analytics without mutation rights."],
    ["Player", "A player is an administered championship record in the current release. Registration, approval, auction state, and team allocation are managed by staff; no player self-service screen is exposed."],
], [37 * mm, 138 * mm])
h2("Shared application shell")
table([
    ["Area", "Function"],
    ["PlayNeml brand", "Returns visual identity for the platform; the active championship remains isolated."],
    ["Active championship selector", "Switches workspace and resets route data to the selected championship. Only accessible championships are listed."],
    ["Role-based navigation", "Menu sections and routes are loaded from server-side role/screen mappings."],
    ["User card", "Shows signed-in user or room viewer and effective role for the current championship."],
    ["Logout / Leave room", "Ends the staff session or clears the viewer-room session and returns to sign-in."],
], [47 * mm, 128 * mm])

story.append(PageBreak())
h1("2. Architecture, isolation, and data flow")
p("The browser uses a Next.js interface. A Spring Boot API enforces authentication and championship-scoped authorization. PostgreSQL persists all operational data in the play_neml schema. Live auction and match events use isolated WebSocket topics, so one championship cannot receive another championship's stream.")
arch = ROOT / "docs" / "architecture" / "playneml-system-architecture.png"
if arch.exists():
    with PILImage.open(arch) as im:
        aw, ah = im.size
    scale = min((PAGE_W - 2 * MARGIN_X) / aw, (115 * mm) / ah)
    story.append(Image(str(arch), width=aw * scale, height=ah * scale))
    story.append(Paragraph("Repository architecture diagram.", styles["TinyX"]))
h2("Security and operational safeguards")
for item in [
    "Staff login uses an HTTP-only authentication cookie; the browser code cannot read the token.",
    "Viewer access uses a room-scoped token and receives read-only navigation.",
    "Every API request carries championship context; auction requests also carry the active auction context.",
    "Team captains are bound to one team and cannot bid for another team.",
    "Configuration, result corrections, delivery reversals, and target overrides are versioned or audited where supported.",
    "One-time generated passwords are displayed once and also queued through message_tracker for delivery.",
]: bullet(item)

story.append(PageBreak())
h1("3. Championship lifecycle - start to finish")
table([
    ["Phase", "Owner", "Completion gate", "Primary screens"],
    ["1. Creation", "Super Admin", "Championship and championship-admin identity created", "Championships, Launch Championship"],
    ["2. Configuration", "Championship Admin", "Competition, branding, auction, roster, and sport rules valid", "Championship Setup, Competition Control"],
    ["3. Team provisioning", "Championship Admin", "Required teams and captain accounts exist", "Teams & Captains"],
    ["4. Player registration", "Championship Admin", "Eligible player pool and auction order finalized", "Players"],
    ["5. Auction", "Admin + Captains", "Auction status COMPLETED and allocations valid", "Auction, Teams, Auction History"],
    ["6. Squad confirmation", "Captains + Admin", "Every valid squad confirmed and locked", "Squad Confirmation"],
    ["7. League stage", "Championship Admin", "League fixtures generated and completed", "Competition Control, Matches, Score Board"],
    ["8. Playoffs", "Championship Admin", "League table frozen; qualifiers and semifinal results complete", "Competition Control, Matches"],
    ["9. Final", "Championship Admin", "Final result recorded", "Matches, Competition Control"],
    ["10. Completed", "System/Admin", "Champion and runner-up visible; records retained", "Dashboard, Score Board, Analytics"],
], [27 * mm, 31 * mm, 69 * mm, 48 * mm])
callout("Do not skip lifecycle gates. The platform intentionally blocks fixture creation until all squads are locked, and blocks later competition actions until their earlier-stage conditions are satisfied.")

story.append(PageBreak())
h1("4. End-to-end operating procedure")
steps = [
    ("A. Launch", "Sign in as Super Admin. Open Launch Championship. Enter championship identity, sport, viewer access, and administrator details. Submit once. Securely copy the one-time administrator password."),
    ("B. Configure", "Sign in as the new Championship Admin. In Championship Setup set auction name, purse, player pricing, bid increment, timer, and squad composition. In Competition Control set teams, roster bounds, schedule, scoring, playoffs, branding, auction policy, quotas, and sport rules."),
    ("C. Provision", "Create every franchise in Teams & Captains. Give each captain the issued credentials through the approved delivery path. Confirm the championship is active and the target team count is reached."),
    ("D. Register", "Add or import players one by one through Players. Verify name, gender, skill, base price, and auction order. Resolve duplicates and invalid prices before auction day."),
    ("E. Auction", "Open Auction Arena. Verify teams, budgets, roster limits, player order, timer, and WebSocket connectivity. Start or select a player, accept bids, sell to highest bidder or mark unsold, then move to the next player. Complete only after allocations are final."),
    ("F. Confirm squads", "Each captain reviews only the assigned roster and confirms it after auction completion. The Championship Admin reviews rule chips and issues, approves/locks each squad or locks all confirmed squads. Reopen only when a documented correction is required."),
    ("G. Generate league", "In Competition Control save the final schedule configuration and generate league fixtures. The system uses team count, round-robin mode, dates, venues, rest rules, and blackout dates."),
    ("H. Run matches", "On Matches, open each fixture. For badminton-like formats assign eligible players and record format scores. For cricket lock playing XIs, record toss, start innings, and enter each delivery. Correct results only with the audited correction path."),
    ("I. Freeze and qualify", "When every league fixture is complete, confirm standings and penalties. Use Freeze table & generate playoffs. Review fixed seeds and bracket; do not expect later league edits to silently reseed the playoffs."),
    ("J. Complete playoffs/final", "Score semifinal fixtures, then the generated final. When the final is complete, verify champion and runner-up in Competition Control and Dashboard."),
    ("K. Close and retain", "Review Auction History, standings, format leaders, top performers, audit events, and any result corrections. Export or archive operational evidence according to organization policy."),
]
for title, text in steps:
    story.append(KeepTogether([Paragraph(esc(title), styles["H3x"]), Paragraph(esc(text), styles["BodyX"])]))

screen("5. Sign in", "/login", "All staff", "01-login",
       "Authenticates staff and directs them into their role-specific workspace. It also provides the entry point for spectator access.",
       [("Email", "Issued staff login ID. Required and validated as an email address."),
        ("Password", "Current account password. Required; obscured during entry."),
        ("Enter Championship", "Submits credentials. A successful login creates an HTTP-only session and opens the first permitted screen."),
        ("Join a championship room", "Opens read-only spectator access without a staff account."),
        ("Left-side platform statements", "Explain multi-tenancy, real-time auction behavior, and multi-sport support; they are informational.")],
       ["Use only the credentials issued for your role.", "If a user is assigned to multiple championships, choose the active championship after login."],
       "Never place production credentials in screenshots, chat messages, or shared documents.")

screen("6. Join a viewer room", "/room/join", "Spectator", "02-viewer-room",
       "Creates a room-scoped, read-only viewer session for following the championship without a staff account.",
       [("Room code", "Championship room identifier. Entry is normalized to uppercase."),
        ("Passcode", "Required for private rooms; may be empty for a public room if the backend permits it."),
        ("Enter viewer room", "Validates the room and stores a temporary viewer session."),
        ("Championship staff? Sign in", "Returns to staff authentication.")],
       ["Share room access only with the intended audience.", "Viewer navigation excludes administrative mutations."],
       "A viewer token takes precedence over a staff cookie in the client. Leave the room before attempting a staff login in the same tab.")

screen("7. Championship portfolio", "/admin/championships", "Super Admin", "03-championships",
       "Lists every championship the platform administrator can monitor and opens a selected championship context.",
       [("Championship card", "Displays championship name, sport, room code, and lifecycle status."),
        ("Status chip", "DRAFT, ACTIVE, COMPLETED, or ARCHIVED."),
        ("Room code", "Code used by spectators to locate the viewer room."),
        ("Launch championship", "Opens the provisioning form."),
        ("Card click", "Selects that championship and opens its dashboard context.")],
       ["Use the portfolio to verify duplicate names and room codes before creating another championship."])

screen("8. Launch Championship", "/admin/championship-launchpad", "Super Admin", "04-launch-championship",
       "Atomically creates the championship, viewer-room access, championship administrator, and credential notification record.",
       [("Championship name", "Required public/operational name."),
        ("Sport", "BADMINTON, CRICKET, FOOTBALL, BASKETBALL, VOLLEYBALL, or OTHER. Drives engine capabilities where implemented."),
        ("Room code", "Optional uppercase identifier, maximum 32 characters. If blank, the server generates one."),
        ("Public viewer room", "When on, anyone with the room code can follow and no passcode is collected."),
        ("Viewer passcode", "Required when the room is private. Eye icon toggles visibility."),
        ("Admin full name", "Required name for the operational owner."),
        ("Admin email", "Required login identifier; must be a valid email."),
        ("Admin mobile", "Required notification destination/contact number."),
        ("Launch championship", "Enabled only when all required values are present. The initial championship starts in DRAFT."),
        ("Success summary", "Shows room code, administrator, email, one-time password, and message queue status."),
        ("Launch another / View championships", "Resets the form or returns to the portfolio.")],
       ["Copy the temporary password from the success state before leaving.", "Send credentials through an approved channel and require a password change operationally if supported by your deployment."],
       "Creation is atomic: if provisioning fails, the platform rolls back the combined operation.")

screen("9. Dashboard", "/dashboard", "Championship Admin, Team Captain, Spectator", "05-dashboard",
       "Summarizes championship health, lifecycle progress, blockers, fixture activity, standings, and role-permitted next actions.",
       [("Active championship", "Selected tenant context in the left navigation."),
        ("Competition control", "Appears when the role has permitted competition actions."),
        ("Current phase", "Creation through Archived, plus a calculated lifecycle progress percentage."),
        ("Teams & players", "Counts isolated to the active championship."),
        ("Squads locked", "Locked squads over total squads; the league gate is satisfied when all are locked."),
        ("Current leader", "Top standings team, or a placeholder before league play."),
        ("Required before next phase", "Server-provided blockers that must be cleared."),
        ("Upcoming fixtures", "Stage, match number, opponents, date, and venue."),
        ("Recently completed", "Latest finished fixtures."),
        ("Champion panel", "Appears after the final, with champion and runner-up."),
        ("Team match standings", "Badminton widget showing leading teams and points when supported.")],
       ["Treat blockers as the authoritative to-do list for the next lifecycle transition."])

screen("9A. Captain Dashboard", "/dashboard", "Team Captain", "20-captain-dashboard",
       "Shows the captain the championship lifecycle, assigned-team context, league readiness, and read-only competition information without exposing administrator mutations.",
       [("Active championship", "Selected championship context; switching is limited to championships assigned to the signed-in captain."),
        ("User card", "Shows the captain identity and TEAM CAPTAIN role."),
        ("Current phase", "Current lifecycle phase and calculated progress percentage."),
        ("Teams & players", "Championship totals provided for context."),
        ("Squads locked", "Locked-team count over total teams. Captains contribute by confirming their assigned squad."),
        ("Current leader", "Leading team from the current standings, or a placeholder before results exist."),
        ("Required before the next phase", "Read-only blockers such as incomplete league configuration or unlocked squads."),
        ("Upcoming fixtures", "Scheduled matches relevant to the active championship."),
        ("Recently completed", "Latest completed results."),
        ("Captain navigation", "Auction, Scoreboard, Matches, Squad Confirmation, League & Playoffs, Teams, analytics, and Auction History according to role mapping.")],
       ["Use Auction only for the assigned team.", "Open Squad Confirmation after the auction is completed and confirm only after verifying the roster."],
       "Lifecycle blockers are informational for captains; championship-wide configuration and locking remain administrator actions.")

screen("10. Championship Setup - auction and roster", "/admin/championship-settings", "Championship Admin", "06-championship-setup",
       "Provides the fast operational setup for the auction and basic roster guardrails. Saving a draft creates the default auction and activates the workspace.",
       [("Auction name", "Required display name for the championship's auction."),
        ("Team purse", "Positive budget allocated to each team. Entered in rupees; changes are blocked once bidding begins."),
        ("Player base price", "Positive default opening price for new players."),
        ("Bid increment", "Positive amount added between valid bids."),
        ("Bid timer", "Bid window in seconds; minimum 5."),
        ("Additional rules", "Free-text operational rules such as eligibility or tie handling."),
        ("Maximum squad size", "Maximum purchased players; minimum 1."),
        ("Minimum male / female", "Required composition. Their sum cannot exceed maximum squad size."),
        ("Roster validation", "Shows used required slots and turns warning-colored when invalid."),
        ("Opening price / Bid window", "Read-only summaries of base price and timer."),
        ("Save & activate", "Validates and saves settings; activates a DRAFT championship.")],
       ["Finalize purse and pricing before the first bid.", "Use Competition Control for detailed league, branding, quota, and sport-engine settings."],
       "Purse changes after bidding begins can invalidate financial consistency and are intentionally blocked.")

screen("11. Teams & Captains", "/admin/team-management", "Championship Admin", "07-teams-captains",
       "Creates a franchise and its dedicated captain account, then shows all teams in the championship.",
       [("Team name", "Required franchise name."),
        ("Short code", "Required uppercase abbreviation, maximum 6 characters; used in compact score and fixture displays."),
        ("Colour", "Team primary color used for badges, cards, charts, and bracket markings."),
        ("Captain full name", "Required identity shown in the user card and audit context."),
        ("Captain email", "Required login ID."),
        ("Captain mobile", "Required notification/contact value."),
        ("Create captain login", "Creates team, user, championship role, and one-time credentials. Disabled until the championship is ACTIVE."),
        ("Provisioned result", "Shows captain name/email, one-time password, and whether the credential message was queued."),
        ("Team cards", "Show short code, team name, player count, and available purse."),
        ("Tenant scoped", "Confirms the list belongs only to the active championship.")],
       ["Create exactly the configured number of teams.", "Copy each one-time password before changing screens."])

screen("12. Players and Add/Edit Player", "/players", "Championship Admin (edit); Captain/Viewer (read where mapped)", "08-players",
       "Maintains the auction player pool and displays allocation status.",
       [("Order", "Auction order. If omitted in Add Player, the server assigns the next order."),
        ("Name", "Player full name; required in the dialog."),
        ("Gender", "MALE or FEMALE; used by roster and playing-format validation."),
        ("Skill", "Elite, Pro, Advanced, or Intermediate."),
        ("Base Price", "Opening auction price in rupees; number step 100,000."),
        ("Status", "AVAILABLE, ON_BLOCK, SOLD, or UNSOLD."),
        ("Team", "Allocated team after sale; blank before allocation."),
        ("Add Player", "Opens the player dialog using the configured default base price."),
        ("Full Name", "Required player name in Add/Edit Player."),
        ("Auction Order", "Optional numeric sequence; placeholder Auto."),
        ("Save / Cancel", "Creates or updates the record, or closes without saving."),
        ("Edit", "Opens existing values for correction."),
        ("Delete", "Requires confirmation and removes the player if backend rules allow it.")],
       ["Finish order and pricing checks before the auction.", "Avoid deleting players after dependent bids, allocations, or match records exist."],
       "The screenshot shows the list; Add Player opens a modal containing Full Name, Gender, Skill Level, Base Price, and Auction Order.")

screen("13. Auction Arena - administrator", "/auction", "Championship Admin", "09-auction",
       "Operates the live player auction, receives real-time bids, enforces budgets/roster limits, and creates final allocations.",
       [("Status", "NOT STARTED, RUNNING, PAUSED, or COMPLETED."),
        ("Timer", "Seconds remaining for the active player; warning styling appears when low."),
        ("Players left", "Number of players still available for auction."),
        ("On the block", "Current player with gender, skill, base price, current bid, timer/leader."),
        ("Edit base price", "Admin-only pencil; base price minimum and step are 100,000."),
        ("Bidding team", "Admin can select the team represented by a bid."),
        ("Bid amount", "Must meet Min next and the configured increment."),
        ("Quick minimum", "Resets amount to the smallest valid next bid."),
        ("Place Bid", "Submits player, team, and amount."),
        ("Start / Pause / Resume", "Controls auction clock and RUNNING state."),
        ("Undo Bid", "Invalidates the latest bid without deleting its audit/history presence."),
        ("Sell (Highest)", "Allocates the player to the highest bidder at the current amount."),
        ("Mark Unsold", "Closes the current player without allocation."),
        ("Reset Unsold", "Returns all UNSOLD players to AVAILABLE after confirmation."),
        ("Next Player", "Advances according to order."),
        ("Pick a specific player", "Overrides sequence and places a selected available player on the block."),
        ("Coin Toss", "Randomly chooses among two or more selected tied teams."),
        ("Force Reset / Force Complete", "Exceptional status overrides protected by confirmation."),
        ("Bidding History", "Live chronological feed; undone bids are struck through."),
        ("Team purse cards", "Remaining purse, slots, male/female progress, leading indicator, and quick-bid behavior.")],
       ["Use Sell only after verbally and visually confirming the highest bidder.", "Complete the auction only when all intended players are resolved."],
       "Force Reset and Force Complete are recovery controls, not routine workflow actions.")

screen("14. Auction Arena - captain", "/auction", "Team Captain", "21-captain-auction",
       "Gives a captain a team-bound bidding experience and read-only visibility into the shared auction state.",
       [("Your team", "Fixed to the captain's assigned team; cannot be changed."),
        ("Bid amount", "Editable valid next bid when a player is on the block."),
        ("Place Bid", "Submits only for the assigned team."),
        ("Bidding History", "Shows live bid events and amount progression."),
        ("Purse cards", "Shows remaining budgets and roster composition for all teams."),
        ("No admin controls", "Start, sell, unsold, reset, and force actions are hidden.")],
       ["Watch remaining purse, squad slots, and gender quotas before every bid."])

screen("15. Teams", "/teams", "Championship Admin, Captain, Spectator", "10-teams",
       "Compares team budgets and squad composition, then shows the selected team's purchased players.",
       [("Team selector card", "Name, short code, roster slots, match points, purse remaining, and spend bar."),
        ("Total", "Purchased players over maximum squad size."),
        ("M / F", "Male and female counts compared with configured minimums."),
        ("Spent", "Purse total minus purse remaining."),
        ("Squad table - Player", "Allocated player name."),
        ("Gender", "Player roster category."),
        ("Skill", "Registered skill level."),
        ("Base", "Original auction opening price."),
        ("Sold Price", "Winning allocation amount.")],
       ["Use this screen immediately after auction completion to reconcile allocations and budgets."])

screen("16. Auction History", "/history", "Championship Admin, Team Captain", "11-auction-history",
       "Provides a chronological, championship-scoped record of every bid.",
       [("Time", "Local formatted bid timestamp."),
        ("Player", "Player associated with the bid."),
        ("Team", "Submitting team."),
        ("Status", "Active or Undone. Undone rows remain visible and are struck through."),
        ("Amount", "Bid amount formatted in compact currency."),
        ("No bids yet", "Empty state before any bidding activity.")],
       ["Use active/undone status to reconcile disputes; do not infer a sale from a bid alone."],
       "This is bid history, not a sale ledger. Confirm allocations on Teams and player SOLD status.")

screen("17. Squad Confirmation", "/squad-confirmation", "Championship Admin and Team Captain", "12-squad-confirmation",
       "Implements the post-auction approval gate: captains confirm valid rosters and the administrator locks them before fixtures can start.",
       [("Phase status", "NOT READY, READY, IN PROGRESS, or COMPLETED."),
        ("Progress bar", "Locked squads over total squads."),
        ("Ready / Confirmed / Locked", "Counts teams by validation and approval stage."),
        ("Team card", "Player count, male/female counts, roster validity, and DRAFT/CONFIRMED/LOCKED state."),
        ("Roster rule chips", "Validate exact player count and minimum male/female requirements."),
        ("Validation issues", "Backend explanations for an invalid roster."),
        ("Roster table", "Sequence, player, gender, skill, and allocation status."),
        ("Notes", "Optional operational reason stored with confirm/lock/reopen actions."),
        ("Confirm this squad", "Captain-only for assigned team; requires completed auction and valid DRAFT roster."),
        ("Approve & lock squad", "Admin-only for a CONFIRMED squad."),
        ("Reopen squad", "Admin-only correction path for CONFIRMED/LOCKED squads."),
        ("Lock all & complete Phase 2", "Enabled only when every team is confirmed or already locked."),
        ("Recent activity", "Actor, team, action, timestamp, and notes."),
        ("Status timeline", "Roster ready, captain confirmed, admin locked.")],
       ["Captains cannot confirm before auction completion.", "Matches remain locked until every squad is LOCKED."],
       "Reopening a locked squad deliberately re-closes the league gate until the squad is approved again.")

screen("18. Competition Control - overview", "/competition", "Championship Admin; selected information visible to permitted roles", "13-competition-control",
       "The full league and playoff control center. It combines configuration versions, lifecycle gates, scheduling policy, competition generation, sport rules, fixtures, bracket, and audit trail.",
       [("Version / status", "Current competition configuration version and DRAFT/VALID/LOCKED/SUPERSEDED state."),
        ("Lifecycle", "Current championship phase."),
        ("Locked squads", "League gate progress."),
        ("League fixtures", "Completed league fixtures over generated league fixtures."),
        ("Qualifiers", "Configured number of teams advancing."),
        ("Next phase blockers", "Server-calculated requirements for the next transition."),
        ("Competition stages", "Stage type, started timestamp, and NOT STARTED/ACTIVE/COMPLETED/FROZEN status."),
        ("Validation & lock map", "Version, status, editability, dependencies, actor/time, and validation messages for each configuration section."),
        ("Fixtures", "Stage, match number, teams, scheduled date, venue, and status."),
        ("Playoff bracket", "Semifinal seeds and results, then generated final."),
        ("Competition audit", "Event type, entity, actor, revision, reason, correlation ID, payload, and occurrence time."),
        ("Champion panel", "Winner and runner-up after final completion.")],
       ["Resolve blockers before generating fixtures or playoffs.", "Review configuration version before any destructive regeneration decision."],
       "This long screen contains several configuration sections documented on the following pages.")

story.append(PageBreak())
h1("19. Competition Control - championship and schedule fields")
p("Route: /competition | Primary access: Championship Admin")
table([["Field", "Meaning / accepted value"]] + [
    ("Championship preset", "Small Corporate League, Standard Corporate League, or Custom Championship."),
    ("Target teams", "Expected participating teams; minimum 2."),
    ("Maximum teams", "Upper team-count bound; minimum 2."),
    ("Roster size minimum / maximum", "Allowed team roster bounds; each minimum 1."),
    ("Playing side", "Players participating per fixture side; minimum 1."),
    ("Timezone", "IANA timezone used to interpret schedule fields."),
    ("Round robin", "Single, Double, or Custom legs."),
    ("Playoff format", "None, Top two final, Semifinals and final, or Semifinals plus third-place and final."),
    ("League start", "Required date/time anchor before Save configuration is enabled."),
    ("Points for win / loss / tie / no result", "Non-negative table points assigned to each outcome."),
    ("Qualifying teams", "Even number, minimum 2, advancing from the league table."),
    ("Fixture spacing days", "Gap between generated slots; 0 to 30."),
    ("Allowed weekdays", "Uppercase weekday list used by generator."),
    ("Daily window start / end", "Earliest and latest local kickoff times."),
    ("Fixture slot minutes", "Reserved duration for each fixture; minimum 15."),
    ("Maximum fixtures per day", "Daily schedule cap; minimum 1."),
    ("Minimum rest hours", "Rest constraint between a team's fixtures; non-negative."),
    ("Blackout dates", "Dates excluded from scheduling, entered as yyyy-mm-dd."),
    ("Tie-breaker priority", "Ordered ranking criteria applied after table points."),
    ("Venues", "One venue per line; enables venue allocation."),
    ("Allow manual fixture date edits", "Permits administrative date changes after generation."),
    ("Allow simultaneous fixtures", "Allows overlapping times when venues permit."),
    ("Allow team twice per day", "Relaxes the once-per-day team constraint."),
    ("Save configuration", "Creates a new validated configuration version."),
    ("Generate league fixtures", "Builds isolated league fixtures after required gates."),
    ("Freeze table & generate playoffs", "Freezes league standings, records qualifiers/seeds, and creates playoff fixtures."),
], [48 * mm, 127 * mm])

story.append(PageBreak())
h1("20. Competition Control - branding, auction, and quotas")
table([["Field", "Meaning / accepted value"]] + [
    ("Display name / Short name", "Public long and abbreviated championship branding."),
    ("Logo reference", "Reference/URL understood by the deployment's asset policy."),
    ("Primary / Secondary color", "Color picker values for visual identity."),
    ("Sponsor", "Optional sponsor name."),
    ("Contact information", "Optional public/operational contact text."),
    ("Public description", "Viewer-facing championship summary."),
    ("Public championship visibility", "Controls public listing/visibility behavior."),
    ("Save branding version", "Persists a new branding configuration version."),
    ("Auction type", "Currently Open ascending."),
    ("Team budget", "Positive team auction budget."),
    ("Minimum bid", "Positive minimum opening bid."),
    ("Bid increment", "Positive increment between bids."),
    ("Timer seconds", "Bid clock, 5 to 600 seconds."),
    ("Maximum retained", "Maximum retained players, minimum 0."),
    ("Auction enabled", "Turns the auction workflow on for the championship."),
    ("Retained players allowed", "Enables pre-auction retention policy."),
    ("Unsold reauction allowed", "Allows UNSOLD players to return to the pool."),
    ("Save auction-policy version", "Persists a new auction configuration version."),
    ("Add quota", "Adds a roster or playing-side quota row."),
    ("Rule code", "Uppercase identifier for the quota."),
    ("Category", "Gender, Skill level, or Player category."),
    ("Value", "Category value to which the quota applies, such as FEMALE."),
    ("Minimum / Maximum", "Optional non-negative lower and upper counts."),
    ("Applies to", "Squad or Playing side."),
    ("Remove", "Deletes the quota from the current editor; save commits the new list."),
    ("Save quota rules", "Validates and persists quota policy."),
], [48 * mm, 127 * mm])

story.append(PageBreak())
h1("21. Competition Control - cricket and badminton rules")
h2("Cricket fields")
table([["Field", "Meaning / accepted value"]] + [
    ("Preset", "T10, T20, ODI, or CUSTOM. Presets populate sides, innings overs, and bowler limits."),
    ("Players per side", "2 to 11."),
    ("Overs per innings", "1 to 50."),
    ("Overs per bowler", "Maximum bowling allocation; minimum 1."),
    ("Required wicketkeepers", "1 up to players per side."),
    ("Tie policy", "Super over, Declare tie, or Administrative decision."),
    ("Maximum super overs", "Non-negative retry limit."),
    ("Powerplay ranges", "Configured over ranges; editing switches the policy to CUSTOM."),
    ("Wide / No-ball penalty runs", "Positive automatic extras."),
    ("Free hit after no-ball", "Enables the free-hit rule."),
    ("Toss required", "Requires toss workflow before innings start."),
    ("Abandonment policy", "Administrative no result or Administrative result."),
    ("Audited target / result override", "Allows exceptional administrative corrections with audit evidence."),
], [48 * mm, 127 * mm])
h2("Badminton fields")
table([["Field", "Meaning / accepted value"]] + [
    ("Rubber preset", "Standard five, Compact three, or Custom program."),
    ("Rubber enabled", "Includes/excludes that rubber in fixtures."),
    ("Label / order", "Display name and positive sequence."),
    ("Gender rule", "Male, Female, Mixed, or Open."),
    ("Participants per side", "Singles/doubles count, maximum 2."),
    ("Best of games", "Number of games in the rubber."),
    ("Points per game", "Target points for each game."),
    ("Win by / score cap", "Required margin and hard cap."),
    ("Maximum appearances per fixture", "Per-player usage cap."),
    ("Tie handling", "League tie points or Administrative decision."),
    ("Multiple rubber categories", "Allows one player across multiple format categories."),
    ("Lineup corrections after start", "Allows post-start lineup corrections."),
    ("Save sport-rule version", "Persists a new sport-engine rule version."),
], [48 * mm, 127 * mm])

screen("22. Matches", "/matches", "Championship Admin (manage); Captain/Viewer (read)", "14-matches",
       "Schedules fixtures after the squad gate, then assigns participants and records sport-specific results.",
       [("Refresh", "Reloads fixture, team, player, and squad readiness data."),
        ("New Match", "Admin-only and disabled until every squad is locked."),
        ("Match list", "Match number, status, teams, completed score, and venue."),
        ("Team A / Team B", "Distinct team selections in the Schedule Match dialog."),
        ("Scheduled at", "Local date/time converted to an ISO timestamp for storage."),
        ("Venue", "Fixture location; defaults to Center Court in the manual dialog."),
        ("Match header", "Teams, venue, status, aggregate format wins, winner."),
        ("Delete", "Admin-only removal after confirmation."),
        ("Format card", "Format short label/name/order, assigned players, live/final score, and winner."),
        ("Assign / Change players", "Selects eligible team players up to players-per-side and gender rule."),
        ("Record result", "Uses plus/minus controls for each side and blocks a tied final score."),
        ("Correct result", "Updates a completed result through the correction endpoint."),
        ("Live updates", "WebSocket events refresh match creation, assignments, and results.")],
       ["Prefer generated league/playoff fixtures for the formal bracket; manual New Match is for permitted league scheduling workflows."],
       "The seeded demonstration championship has not passed the squad gate, so the screenshot shows the intentional locked state.")

story.append(PageBreak())
h1("23. Cricket match operations")
p("The Matches screen embeds a cricket scorecard when the championship sport is CRICKET.")
table([["Field / action", "Meaning"]] + [
    ("Playing XI player chips", "Choose exactly the configured players per side."),
    ("Captain", "Select the captain from the chosen XI."),
    ("Wicketkeeper(s)", "Choose the configured number from the XI."),
    ("Lock XI", "Validates side size, captain, and wicketkeepers; locks the playing side."),
    ("Toss winner", "Team winning the toss."),
    ("Decision", "BAT or BOWL."),
    ("Record toss", "Creates toss state and starts the correct innings flow."),
    ("Batting first / Start without toss", "Available only when toss is not required."),
    ("Live scorecard", "Innings number, batting team, runs/wickets, overs, target, required run rate, and batter summaries."),
    ("Override target", "Exceptional audited target change when enabled."),
    ("Start next innings", "Creates the next innings when none is live and the match is incomplete."),
    ("Striker / Non-striker / Bowler", "Required player references for a delivery."),
    ("Batter runs", "0 to 6."),
    ("Wides / No balls / Byes / Leg byes / Penalty runs", "Non-negative delivery extras."),
    ("Wicket", "Marks a dismissal; reveals Dismissal type."),
    ("Dismissal type", "Bowled, Caught, LBW, Run out, or Stumped."),
    ("Submit delivery", "Adds an idempotent delivery and advances score/strike rules."),
    ("Reverse latest", "Requires a reason and removes only the latest delivery using the expected innings version."),
], [51 * mm, 124 * mm])
callout("For corrections, record a clear reason. Delivery reversals and administrative overrides are operationally sensitive and should remain exceptional.")

story.append(PageBreak())
h1("23A. Badminton match operations")
p("Badminton competition uses the configured rubber formats within each team match. The championship administrator assigns eligible players to each format and records the completed format result through Matches. The current interface records format outcomes; it does not expose a separate rally-by-rally scoring console.")
table([["Field / action", "Meaning"]] + [
    ("Match", "Selected scheduled fixture containing the configured badminton format cards."),
    ("Format card", "One configured rubber, such as men's singles, women's singles, men's doubles, mixed doubles, or a custom label."),
    ("Label / order", "Display name and sequence inherited from the active badminton configuration."),
    ("Gender rule", "Eligibility rule for the format: Male, Female, Mixed, or Open."),
    ("Participants per side", "One for singles or two for doubles, subject to the configured maximum."),
    ("Assign / Change players", "Selects eligible locked-squad players for Team A and Team B before the result is recorded."),
    ("Player reuse rule", "The engine validates whether a player may appear in more than one rubber according to the active configuration."),
    ("Best of games", "Configured match length for the rubber."),
    ("Points per game", "Configured target score for each game."),
    ("Win by / score cap", "Configured winning margin and maximum capped score."),
    ("Team A score / Team B score", "Final recorded score values for the format result."),
    ("Winner", "Derived from the accepted result and applied to team-format wins, match outcome, standings, and analytics."),
    ("Record result", "Validates assigned players and score values, completes the rubber, and broadcasts the updated match state."),
    ("Correct result", "Replaces a completed result only through the administrator correction path with a reason."),
], [51 * mm, 124 * mm])
callout("Complete every required rubber before treating the team match as final. Player eligibility, reuse, gender, and squad-lock rules are enforced from the active configuration.")

screen("24. Score Board", "/scoreboard", "Championship Admin, Captain, Spectator", "15-score-board" if (SCREEN_DIR / "15-score-board.png").exists() else "15-scoreboard",
       "Shows the live league table and optional participation penalties.",
       [("Apply -2 pt penalties", "Includes participation penalties for unplayed squad members."),
        ("Refresh", "Reloads standings immediately; match WebSocket events also refresh automatically."),
        ("#", "Current rank."),
        ("Team", "Team name, short code, color, and leader marker."),
        ("P", "Team matches played."),
        ("W / L", "Team match wins and losses."),
        ("FW / FL", "Individual format wins and losses."),
        ("Diff", "Format wins minus format losses."),
        ("Base", "Table points before penalties."),
        ("Penalty", "Participation deduction."),
        ("Points", "Final ranking points."),
        ("Ranking order", "Total points, head-to-head, format wins, then format difference.")],
       ["Confirm penalty policy before freezing the table for playoffs."],
       "The participation notice explains the -2 points per absentee rule when a penalty is present.")

screen("25. Team Analysis", "/analysis", "Championship Admin, Captain, Spectator", "16-team-analysis",
       "Explains team performance, format strengths/weaknesses, head-to-head record, and squad participation.",
       [("Team tabs", "Select the team to analyze."),
        ("Matches / Wins / Losses / Win %", "Top-level team performance KPIs."),
        ("Format performance", "Wins, losses, and win percentage by playing format."),
        ("Strongest / Weakest", "Best and worst format based on recorded results."),
        ("Head to head", "Played, wins, and losses against each opponent."),
        ("Players used", "Distinct squad participants over squad size."),
        ("Participation %", "Share of squad members who have appeared."),
        ("Unplayed", "Count/list of players with no appearance; relevant to penalties.")],
       ["Use participation data before the final league fixtures to avoid preventable penalties."])

screen("26. Format Leaders", "/format-leaders", "Championship Admin, Captain, Spectator", "17-format-leaders",
       "Ranks teams within each supported match format by total format wins.",
       [("Format badge", "Short format code such as MS, WS, MD, XD, or MD2."),
        ("Leader", "Current leading team for the format."),
        ("Wins", "Leader's number of format wins."),
        ("All teams", "Compact ordered team list and win totals."),
        ("No matches decided", "Empty state for a format without completed results.")],
       ["Format leadership does not replace the overall league table; it is a specialist view."])

screen("27. Top Performers", "/top-performers", "Championship Admin, Captain, Spectator", "18-top-performers",
       "Ranks individual players by wins and summarizes streak, efficiency, and participation indicators.",
       [("Rank", "Position in the main most-wins table."),
        ("Player / Gender", "Player identity and category."),
        ("Team", "Current allocated team short code."),
        ("Played / Wins / Losses", "Appearance results."),
        ("Win %", "Wins divided by matches played."),
        ("Streak", "Longest winning streak; flame appears for notable streaks."),
        ("Avg Margin", "Average point/run margin where supported."),
        ("Longest Streaks", "Top five by streak."),
        ("Best Win %", "Top five among players with at least two matches."),
        ("Most Matches", "Top five by appearances."),
        ("No player stats yet", "Shown until match/player statistics exist.")],
       ["Compare players only within the same sport and scoring context."])

screen("28. Announcements", "/announcements", "Championship Admin and Spectator where mapped", "19-announcements",
       "Reserved for official tournament announcements, notifications, and updates.",
       [("Coming soon", "Current implementation is a placeholder and does not yet provide create/edit fields."),
        ("Navigation visibility", "Screen access is still role-mapped even though operational publishing is not implemented.")],
       [],
       "Do not treat this screen as an active communication channel until announcement publishing is implemented and tested.")

story.append(PageBreak())
h1("29. Operational closeout checklist")
for item in [
    "Champion and runner-up match the completed final result.",
    "All league and playoff fixtures show the intended final status and score.",
    "Score Board rankings reflect the agreed penalty setting and tie-break order.",
    "Auction History contains expected bid activity; undone bids are explained.",
    "Teams and Players show reconciled SOLD/UNSOLD status, roster membership, sold price, and purse balance.",
    "Every squad is LOCKED, or any reopened squad has documented corrective notes.",
    "Competition audit contains result corrections, reversals, configuration changes, and playoff generation events.",
    "Viewer-room visibility and passcode policy are appropriate for post-event access.",
    "Any external exports, backups, or archives are handled according to company retention policy.",
]: bullet(item)
h2("Common blockers and responses")
table([
    ["Symptom", "Likely cause", "Response"],
    ["No screens assigned", "Role/screen mapping missing or disabled", "Ask the platform administrator to restore database-driven navigation access."],
    ["Auction unavailable", "No default auction configured", "Championship Admin saves Championship Setup and activates the workspace."],
    ["New Match disabled", "One or more squads not locked", "Complete captain confirmations and admin lock in Squad Confirmation."],
    ["Generate league unavailable", "Configuration or squad gate incomplete", "Resolve dashboard/competition blockers and save a valid configuration."],
    ["Generate playoffs unavailable", "League not complete", "Finish every league fixture and confirm standings."],
    ["Bid rejected", "Budget, roster, quota, timer, role, or minimum-next-bid rule", "Read the server message and correct the specific constraint; do not retry blindly."],
    ["Viewer cannot enter", "Room code/passcode mismatch or access policy", "Confirm exact room code, public/private state, and current passcode."],
], [41 * mm, 58 * mm, 76 * mm])

story.append(PageBreak())
h1("30. Status and terminology glossary")
table([
    ["Term", "Meaning"],
    ["DRAFT championship", "Created but not yet operationally activated/configured."],
    ["ACTIVE championship", "Operational workspace is available."],
    ["COMPLETED championship", "Final winner is established and championship lifecycle is finished."],
    ["ARCHIVED championship", "Retained historical championship."],
    ["AVAILABLE player", "Eligible to be placed on the auction block."],
    ["ON BLOCK player", "Current live auction player."],
    ["SOLD / UNSOLD", "Allocated to a team / closed without allocation."],
    ["DRAFT squad", "Not yet confirmed by captain."],
    ["CONFIRMED squad", "Captain approved and awaiting admin lock."],
    ["LOCKED squad", "Immutable approved roster satisfying the league gate."],
    ["SCHEDULED / LIVE / COMPLETED match", "Fixture has not started / is being scored / has a final result."],
    ["FROZEN stage", "Standings/qualifiers fixed for downstream bracket generation."],
    ["Configuration version", "Immutable revision marker used to track policy changes."],
    ["Correlation ID", "Request trace identifier connecting UI actions, API logs, and audit evidence."],
    ["Rubber", "One badminton format contest inside a team match."],
    ["Format wins", "Number of individual formats/rubbers won inside team matches."],
], [45 * mm, 130 * mm])
h2("Guide basis")
p("This guide was produced from the local running platform, captured role-specific screens, frontend field definitions, backend DTOs and lifecycle services, seeded demonstration data, README, and operational runbook. Screenshots show demo data and may differ from production branding or championship state.")

outputs = []
if ARGS.format in ("docx", "both"):
    outputs.append(build_word_guide(story, ARGS.docx_out))
if ARGS.format in ("pdf", "both"):
    ARGS.pdf_out.parent.mkdir(parents=True, exist_ok=True)
    doc = GuideDoc(str(ARGS.pdf_out))
    doc.build(list(story))
    outputs.append(ARGS.pdf_out)
for output in outputs:
    print(output)
