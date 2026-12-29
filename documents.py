import unicodedata, os
from io import BytesIO
from pathlib import Path
import zipfile
from functools import lru_cache


OCR_DIR = Path("data/ocr-1.4.4")
OCR_MODELS = {"det": "ch_PP-OCRv4_det_infer.onnx", "rec": "ch_PP-OCRv4_rec_infer.onnx",
              "cls": "ch_ppocr_mobile_v2.0_cls_infer.onnx"}


def load_reader(folder=None):
    from rapidocr_onnxruntime import RapidOCR

    paths = {key + "_model_path": str((folder / name).resolve())
             for key, name in OCR_MODELS.items()} if folder else {}
    return RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1, **paths)


@lru_cache
def reader():
    return load_reader(OCR_DIR if OCR_DIR.exists() else None)


def ocr_image(raw):
    rows, _ = reader()(raw)
    return "\n".join(row[1] for row in rows or [])


def pages(name, raw, start=0):
    ext = Path(name).suffix.lower()
    if ext == ".pdf":
        import pymupdf as pdf

        with pdf.open(stream=raw, filetype="pdf") as doc:
            for number in range(start, len(doc)):
                p = doc[number]
                t = p.get_text(sort=True).strip()
                if not t:
                    rows, _ = reader()(p.get_pixmap(matrix=pdf.Matrix(2, 2)).tobytes())
                    t = "\n".join(row[1] for row in rows or [])
                elif os.getenv("OCR_IMAGES") == "true":
                    for image in p.get_images(full=True):
                        if image[2] >= 240 and image[3] >= 100:
                            extra = ocr_image(doc.extract_image(image[0])["image"])
                            if extra and extra not in t:
                                t += "\n" + extra
                yield f"第{p.number + 1}页", t
    elif ext in (".png", ".jpg", ".jpeg"):
        rows, _ = reader()(raw)
        yield "图片", "\n".join(row[1] for row in rows or [])
    elif ext == ".docx":
        from docx import Document

        d = Document(BytesIO(raw))
        head = ""
        for i, p in enumerate(d.paragraphs, 1):
            if p.style.name.startswith("Heading"):
                head = p.text
            yield f"{head} · 第{i}段", p.text
        if os.getenv("OCR_IMAGES") == "true":
            for i, rel in enumerate(d.part.rels.values(), 1):
                if (
                    not rel.is_external
                    and rel.reltype.endswith("/image")
                    and rel.target_part.content_type in ("image/png", "image/jpeg")
                ):
                    yield f"插图{i}", ocr_image(rel.target_part.blob)
        for i, t in enumerate(d.tables, 1):
            yield (
                f"表{i}",
                "\n".join(" ".join(c.text for c in row.cells) for row in t.rows),
            )
    elif ext == ".pptx":
        from pptx import Presentation

        for i, s in enumerate(Presentation(BytesIO(raw)).slides, 1):
            text = [x.text for x in s.shapes if x.has_text_frame]
            if os.getenv("OCR_IMAGES") == "true":
                text.extend(
                    ocr_image(x.image.blob)
                    for x in s.shapes
                    if x.shape_type == 13 and x.image.ext in ("png", "jpg", "jpeg")
                )
            yield f"第{i}张", "\n".join(text)
    elif ext in {".txt", ".md", ".csv"}:
        for i, line in enumerate(raw.decode("utf-8-sig").splitlines(), 1):
            yield f"第{i}段", line
    else:
        raise ValueError("不支持此格式")


def parse(name, raw):
    return chunks(pages(name, raw))


def chunks(rows):
    parts = []
    for loc, t in rows:
        t = unicodedata.normalize("NFKC", t).strip()
        for i in range(0, len(t), 450):
            if t[i : i + 500].strip():
                parts.append([loc, t[i : i + 500]])
    if not parts:
        raise ValueError("无可读文本")
    return parts


def render(t):
    import pymupdf as pdf

    d = pdf.open()
    for i, line in enumerate(
        [s[j : j + 36] for s in t.splitlines() for j in range(0, max(1, len(s)), 36)]
    ):
        if i % 37 == 0:
            p = d.new_page()
        p.insert_text((38, 55 + 20 * (i % 37)), line, fontname="china-s", fontsize=13)
    return d.tobytes()


def bundle(items, folder, mode, summary=""):
    import pymupdf as pdf

    buf = BytesIO()
    out = pdf.open()
    toc = []
    errors = []
    ok = []
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for i, (f, raw) in enumerate(items, 1):
            week = f" W{f['week']}" if f["week"] else ""
            title = f"{i:02} {f['course']}{week} {f['name']}"
            if raw is None:
                errors.append(title)
                continue
            z.writestr(folder + "/" + str(i).zfill(2) + "-" + f["name"], raw)
            try:
                if mode == "merge":
                    data = (
                        raw
                        if f["name"].lower().endswith(".pdf")
                        else render("\n".join(a + " " + b for a, b in f["parts"]))
                    )
                    with pdf.open(stream=data, filetype="pdf") as src:
                        start = len(out) + 1
                        out.insert_pdf(src)
                        toc.append([1, title, start])
                ok.append(title)
            except Exception:
                errors.append(title)
        if toc:
            out.set_toc(toc)
            z.writestr(folder + "/合集.pdf", out.tobytes())
        z.writestr(
            folder + "/目录.txt",
            "\n".join(f"{p} 页  {t}" for _, t, p in toc) or "\n".join(ok),
        )
        if summary:
            z.writestr(folder + "/摘要.md", summary)
    return buf.getvalue(), ok, errors
