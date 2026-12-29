"""Cloud transfers and short-lived, session-bound handles for native media elements."""

import mimetypes
import re
import secrets
import time
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit
from flask import Response, request, abort
import requests
import school
from student import safe, root
import reader

handles = {}


def valid(path):
    if (
        not isinstance(path, str)
        or not path
        or any(
            p in ("", ".", "..") or "\\" in p or "\x00" in p for p in path.split("/")
        )
    ):
        raise ValueError("无效的云盘路径")
    return path


def source(path):
    r = requests.get(
        school.cloud_url("file", valid(path)),
        params={"access_token": school.auth("pan")["accessToken"], "download": "null"},
        timeout=30,
        allow_redirects=False,
        stream=True,
    )
    with r:
        url = r.headers.get("Location", "")
        target = urlsplit(url)
        if (
            r.status_code not in (302, 307)
            or target.scheme != "https"
            or not (target.hostname or "").endswith(
                (".sjtu.edu.cn", ".myqcloud.com", ".tencentcos.cn")
            )
        ):
            raise ValueError("云盘文件不可用，请刷新目录或重新登录")
        return url


def remote(url, span=None):
    headers = {"Range": span} if span else {}
    r = requests.get(
        url, headers=headers, stream=True, allow_redirects=False, timeout=45
    )
    if r.status_code not in (200, 206):
        r.close()
        raise ValueError("读取失败，请重新打开文件")
    return r


def ticket(site, path):
    now = time.monotonic()
    with school.guard:
        for k in list(handles):
            if handles[k][0] < now:
                handles.pop(k)
        key = secrets.token_urlsafe(24)
        handles[key] = (now + 14400, site, school.auth(site), path)
    return "/campus-media/" + key


def media(key):
    item = handles.get(key)
    if (
        not item
        or item[0] < time.monotonic()
        or school.sessions.get(item[1]) is not item[2]
    ):
        abort(403)
    _, site, _, path = item
    try:
        url = source(path) if site == "pan" else path
        span = request.headers.get("Range")
        r = remote(url, span if span and re.fullmatch(r"bytes=\d*-\d*", span) else None)
    except (ValueError, requests.RequestException):
        abort(502)
    mime = (
        mimetypes.guess_type((path if site == "pan" else urlsplit(path).path))[0]
        or "application/octet-stream"
    )
    if not re.fullmatch(
        r"(image/(png|jpeg|gif|webp)|application/pdf|audio/(mpeg|mp4|wav|ogg)|video/(mp4|webm|quicktime|ogg))",
        mime,
    ):
        mime = "application/octet-stream"
    headers = {
        k: r.headers[k]
        for k in ("Content-Range", "Content-Length", "Accept-Ranges")
        if k in r.headers
    }
    headers.update(
        {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
    )
    response = Response(
        r.iter_content(128 * 1024),
        status=r.status_code,
        headers=headers,
        content_type=mime,
    )
    response.call_on_close(r.close)
    return response


def download(s, path):
    base = root(s)
    base.mkdir(parents=True, exist_ok=True)
    name = safe(path.split("/")[-1])
    with remote(source(path)) as r:
        for i in range(1000):
            target = base / (
                name if not i else f"{Path(name).stem} ({i}){Path(name).suffix}"
            )
            try:
                f = target.open("xb")
            except FileExistsError:
                continue
            try:
                with f:
                    for block in r.iter_content(1024 * 256):
                        f.write(block)
            except Exception:
                target.unlink(missing_ok=True)
                raise
            return dict(name=target.name, folder=str(base))
    raise ValueError("存在过多同名文件")


def handle(s, d):
    op = d["op"]
    folder = d.get("folder", "")
    if folder:
        valid(folder)
    if op == "mkdir" and d.get("confirm") is True:
        name = d["name"].strip()
        if not name or name in (".", "..") or safe(name) != name:
            raise ValueError("请使用有效的文件夹名称，不能包含路径分隔符")
        path = "/".join(filter(None, [folder, name]))
        school.cloud_request("PUT", "directory", path, {}, json={})
        return dict(path=path)
    if op == "capacity":
        used = int(school.cloud_request("GET", "space", "size", {})["size"])
        return dict(used=used, total=school.auth("pan").get("quota"))
    if op not in ("preview", "media", "download"):
        raise ValueError("请确认操作")
    path = valid(d["path"])
    if op == "preview":
        with remote(source(path)) as r:
            data = bytearray()
            for block in r.iter_content(256 * 1024):
                data.extend(block)
                if len(data) > 40 * 1024 * 1024:
                    raise ValueError("文档超过 40 MB，请下载查看")
        try:
            return reader.preview(path.split("/")[-1], bytes(data), d.get("member"))
        except Exception:
            raise ValueError("暂时不能预览此文件，请下载查看") from None
    if op == "media":
        return dict(url=ticket("pan", path))
    if op == "download" and d.get("confirm") is True:
        return resume_download(s,path,d["resume"]) if d.get("resume") else download(s, path)
    raise ValueError("请确认操作")


def organize(d):
    if d.get("confirm") is not True or not d.get("expectedSpace"):
        raise ValueError("请确认操作和云盘账号")
    src = valid(d["path"])
    dst = valid(d["destination"])
    if src == dst or dst.startswith(src + "/"):
        raise ValueError("请选择不同的目标位置，不能移入自身")
    if safe(dst.split("/")[-1]) != dst.split("/")[-1]:
        raise ValueError("名称不能包含特殊字符")
    with school.checked_space(d["expectedSpace"]):
        folder = dst.rpartition("/")[0]
        if any(r["id"] == dst for r in school.listing("pan", folder)):
            raise ValueError("目标已存在，请换一个名称")
        kind = "directory" if d.get("directory") is True else "file"
        field = "copyFrom" if d["op"] == "copy" else "from"
        school.cloud_request("PUT", kind, dst, {"conflict_resolution_strategy": "ask"},
                             json={field: src})
        return {"path": dst}

def resume_download(s, path, key):
    """Append only after the server confirms the exact version and offset."""
    import json
    import uuid
    base = root(s)
    base.mkdir(parents=True, exist_ok=True)
    folder = s.root / "pan-pending" / str(uuid.UUID(key))
    folder.mkdir(parents=True, exist_ok=True)
    part, state = folder / "partial", folder / "source.json"
    identity = [school.auth("pan")["spaceId"], path]
    saved = json.loads(state.read_text("utf8")) if state.exists() else {}
    offset = part.stat().st_size if part.exists() and saved.get("file") == identity and saved.get("etag") else 0
    url = source(path)
    response = None
    if offset:
        try:
            response = remote(url, f"bytes={offset}-")
        except ValueError:
            pass
        if response is not None and not (
            response.status_code == 206 and response.headers.get("ETag") == saved["etag"]
            and response.headers.get("Content-Range", "").startswith(f"bytes {offset}-")
        ):
            response.close()
            response = None
    if response is None:
        offset = 0
        response = remote(url)
    with response as r:
        if not offset:
            part.write_bytes(b"")
        state.write_text(json.dumps(dict(file=identity, etag=r.headers.get("ETag"))), "utf8")
        with part.open("ab") as out:
            for block in r.iter_content(256 * 1024):
                out.write(block)
        if r.headers.get("Content-Length") and part.stat().st_size != offset + int(r.headers["Content-Length"]):
            raise ValueError("下载未完成，请继续")
    name = Path(safe(path.split("/")[-1]))
    for i in range(1000):
        dest = base / (name.name if not i else f"{name.stem} ({i}){name.suffix}")
        try:
            with dest.open("xb") as out:
                try:
                    with part.open("rb") as src:
                        import shutil
                        shutil.copyfileobj(src, out)
                except Exception:
                    out.close()
                    dest.unlink(missing_ok=True)
                    raise
        except FileExistsError:
            continue
        part.unlink()
        state.unlink()
        folder.rmdir()
        return dict(name=dest.name, folder=str(base), resumed=offset)
    raise ValueError("存在过多同名文件")


# One bounded, session-scoped copy for page turns. Never persist a signed URL.
_pdf_lock = Lock()
_pdf_cache = (None, None)


def pdf_bytes(key):
    global _pdf_cache
    with _pdf_lock:
        def validate():
            item = handles.get(key)
            if (not item or item[0] < time.monotonic() or item[1] != "pan"
                    or school.sessions.get("pan") is not item[2]
                    or not item[3].lower().endswith(".pdf")):
                raise ValueError("请重新打开云盘 PDF")
            return item[3]

        path = validate()
        if key != _pdf_cache[0]:
            data = bytearray()
            with remote(source(path)) as r:
                for block in r.iter_content(128 * 1024):
                    data.extend(block)
                    if len(data) > 40 * 1024 * 1024:
                        raise ValueError("超过 40 MB，请使用原版 PDF 预览")
            validate()
            _pdf_cache = (key, bytes(data))
        return _pdf_cache[1]
