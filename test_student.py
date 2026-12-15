import time, zipfile
from io import BytesIO
import pytest
from service import Service
import reader, student


@pytest.fixture
def demo(tmp_path, monkeypatch):
    monkeypatch.setenv("MODE", "demo")
    monkeypatch.setenv("API_KEY", "")
    monkeypatch.setenv("RAG", "basic")
    s = Service(tmp_path / "demo")
    s.sync()
    return s


def test_mirror_preserves_edits_and_skips_repeats(tmp_path, demo):
    s = demo
    student.storage(s, dict(local=str(tmp_path), cloud=str(tmp_path)))
    f = s.items["f4"]
    f["folder"] = "../讲义"
    dest = tmp_path / f["course"] / "_" / "讲义" / f["name"]
    dest.parent.mkdir(parents=True)
    dest.write_text("personal")

    def send():
        student.queue(s, dict(ids=["f4"]))
        for _ in range(300):
            row = student.queue(s, {})[0]
            if not row.get("busy"):
                return row
            time.sleep(0.01)
        raise AssertionError("queue stalled")

    assert send()["status"] == "已下载"
    assert send()["status"] == "已跳过"
    assert dest.read_text() == "personal" and len(list(dest.parent.iterdir())) == 2
    with pytest.raises(PermissionError):
        student.queue(s, dict(ids=["../.env"]))


def test_tutor_sources(demo):
    r = student.tutor(demo, dict(ids=["a0", "f4"], q="要求"))
    assert {v["id"] for v in r["refs"]} == {"a0", "f4"}
    with pytest.raises(ValueError):
        student.tutor(demo, dict(ids=["other"], q="要求"))


def test_safe_readers():
    from openpyxl import Workbook
    from docx import Document
    from pptx import Presentation

    def render(doc, ext):
        out = BytesIO()
        doc.save(out)
        return reader.preview("a." + ext, out.getvalue())["parts"][0][1]

    doc = Document()
    doc.add_paragraph().add_run("重点").bold = True
    assert "<b>重点</b>" in render(doc, "docx")
    book = Workbook()
    book.active["A1"] = "测试"
    assert "<td>测试</td>" in render(book, "xlsx")
    slides = Presentation()
    slides.slides.add_slide(slides.slide_layouts[0]).shapes.title.text = "第一页"
    assert "第一页" in render(slides, "pptx")
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("../a.md", "**重点** <script>alert(1)</script>")
    result = reader.preview("a.zip", buf.getvalue(), "../a.md")["parts"][0][1]
    assert "<strong>" in result and "<script>" not in result
    assert (
        "hello"
        in reader.preview(
            "a.ipynb", b'{"cells":[{"source":["hello"],"cell_type":"code"}]}'
        )["parts"][0][1]
    )
    assert "<td>" in reader.preview("a.csv", b"a,b")["parts"][0][1]
