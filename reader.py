"""Bounded, inert previews. No document macros, scripts or remote resources."""

from html import escape
import base64, csv, io, json, zipfile
from pathlib import Path
from itertools import islice
from markdown_it import MarkdownIt
from pygments import highlight
from pygments.lexers import get_lexer_for_filename
from pygments.formatters import HtmlFormatter
from pygments.util import ClassNotFound


def table(rows):
    return (
        "<table>"
        + "".join(
            "<tr>"
            + "".join(
                "<td>" + escape(str(c if c is not None else "")) + "</td>"
                for c in islice(row, 60)
            )
            + "</tr>"
            for row in islice(rows, 400)
        )
        + "</table>"
    )


def markdown(text):
    md = MarkdownIt("commonmark", {"html": False}).enable("table")
    md.disable(["image", "link", "autolink"])
    return md.render(text)


def picture(blob, mime):
    if (
        mime not in ("image/jpeg", "image/png", "image/gif", "image/webp")
        or len(blob) > 5_000_000
    ):
        return ""
    return (
        '<img alt="插图" src="data:'
        + mime
        + ";base64,"
        + base64.b64encode(blob).decode()
        + '">'
    )


def preview(name, raw, member=None):
    ext = Path(name).suffix.lower()
    stream = io.BytesIO(raw)
    if ext in (".docx", ".pptx", ".xlsx", ".zip"):
        with zipfile.ZipFile(stream) as z:
            if ext == ".zip":
                if member is None:
                    return dict(
                        files=[e.filename for e in z.infolist() if not e.is_dir()][:800]
                    )
                e = z.getinfo(member)
                if e.file_size > 12_000_000 or member.lower().endswith(".zip"):
                    raise ValueError("请下载后查看较大的文件或嵌套压缩包")
                return preview(member, z.read(e))
            if sum(e.file_size for e in z.infolist()) > 150_000_000:
                raise ValueError("文档过大，请下载原件")
        stream.seek(0)
    parts = []
    if ext == ".xlsx":
        from openpyxl import load_workbook

        book = load_workbook(stream, read_only=True, data_only=True)
        for sheet in book.worksheets[:20]:
            parts.append(
                [
                    sheet.title,
                    table(
                        sheet.iter_rows(
                            max_row=min(sheet.max_row or 400, 400),
                            max_col=min(sheet.max_column or 60, 60),
                            values_only=True,
                        )
                    ),
                ]
            )
        book.close()
    elif ext == ".docx":
        from docx import Document
        from docx.table import Table

        doc = Document(stream)
        body = ""
        for item in islice(doc.iter_inner_content(), 1200):
            if isinstance(item, Table):
                body += table(([c.text for c in row.cells] for row in item.rows))
                continue
            tag = "h3" if item.style and item.style.name.startswith("Heading") else "p"
            body += "<" + tag + ">"
            for run in item.runs:
                t = escape(run.text).replace("\n", "<br>")
                if run.bold:
                    t = "<b>" + t + "</b>"
                if run.italic:
                    t = "<i>" + t + "</i>"
                body += t
                for node in run._r.xpath(".//a:blip"):
                    part = doc.part.related_parts.get(
                        node.get(
                            "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed"
                        )
                    )
                    if part:
                        body += picture(part.blob, part.content_type)
            body += "</" + tag + ">"
        parts = [["正文", body]]
    elif ext == ".pptx":
        from pptx import Presentation

        for n, slide in enumerate(Presentation(stream).slides):
            body = ""
            for shape in slide.shapes:
                if shape.has_text_frame:
                    body += "<p>" + escape(shape.text).replace("\n", "<br>") + "</p>"
                if shape.has_table:
                    body += table(
                        ([c.text for c in row.cells] for row in shape.table.rows)
                    )
                if shape.shape_type == 13:
                    body += picture(shape.image.blob, shape.image.content_type)
            parts.append([f"第 {n + 1} 页", body])
            if n >= 199:
                break
    elif ext in (".png", ".jpg", ".jpeg", ".gif", ".webp"):
        parts = [
            [name, picture(raw, "image/" + ("jpeg" if ext == ".jpg" else ext[1:]))]
        ]
    else:
        if b"\0" in raw[:1024]:
            raise ValueError("请下载原文件查看此格式")
        text = raw[:500000].decode("utf-8-sig", "replace")
        if ext == ".csv":
            body = table(csv.reader(io.StringIO(text)))
        elif ext == ".md":
            body = markdown(text)
        elif ext == ".ipynb":
            body = ""
            for cell in json.loads(text)["cells"][:150]:
                source = "".join(cell["source"])
                body += (
                    markdown(source)
                    if cell["cell_type"] == "markdown"
                    else "<pre>" + escape(source) + "</pre>"
                )
                for o in cell.get("outputs", []):
                    body += (
                        "<pre>"
                        + escape(
                            "".join(
                                o.get("text", o.get("data", {}).get("text/plain", ""))
                            )
                        )
                        + "</pre>"
                    )
        else:
            try:
                body = highlight(
                    text,
                    get_lexer_for_filename(name),
                    HtmlFormatter(noclasses=True, linenos="inline"),
                )
            except ClassNotFound:
                body = "<pre>" + escape(text) + "</pre>"
        parts = [[name, body]]
    return dict(parts=parts)
