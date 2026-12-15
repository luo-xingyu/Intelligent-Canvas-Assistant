"""Resume only a validated byte range belonging to the same representation."""

import re
import requests


def fetch(url, part, progress, headers=None, redirects=False):
    validator = part.with_name(part.name + ".validator")
    offset = part.stat().st_size if part.exists() and validator.exists() else 0
    hdr = {"Accept-Encoding": "identity", **(headers or {})}
    if offset:
        hdr.update({"Range": f"bytes={offset}-", "If-Range": validator.read_text()})
    with requests.get(
        url, headers=hdr, stream=True, timeout=45, allow_redirects=redirects
    ) as r:
        if r.status_code == 416 and offset:
            validator.unlink(missing_ok=True)
            return fetch(url, part, progress, headers, redirects)
        r.raise_for_status()
        if (
            r.status_code not in (200, 206)
            or r.headers.get("Content-Encoding", "identity") != "identity"
        ):
            raise ValueError("服务器未返回原始文件")
        tag = r.headers.get("ETag", "")
        if not tag or tag.startswith("W/"):
            tag = r.headers.get("Last-Modified", "")
        if r.status_code == 206:
            m = re.fullmatch(
                r"bytes (\d+)-(\d+)/(\d+)", r.headers.get("Content-Range", "")
            )
            if (
                not m
                or int(m[1]) != offset
                or int(m[2]) + 1 != int(m[3])
                or (offset and tag and tag != hdr["If-Range"])
            ):
                validator.unlink(missing_ok=True)
                raise ValueError("续传内容不一致，请重试")
            total = int(m[3])
        else:
            offset = 0
            total = int(r.headers.get("Content-Length", -1))
        with part.open("ab" if offset else "wb") as out:
            if tag:
                validator.write_text(tag)
            elif not offset:
                validator.unlink(missing_ok=True)
            progress(offset)
            for block in r.iter_content(256 * 1024):
                out.write(block)
                progress(out.tell())
            if total >= 0 and out.tell() != total:
                raise ValueError("下载未完整，请重试")
    validator.unlink(missing_ok=True)
