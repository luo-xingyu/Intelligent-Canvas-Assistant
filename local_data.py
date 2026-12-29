"""Account-local course cache. Never operate on downloads, notes or drafts."""
from pathlib import Path
import os
import shutil
import re

import requests

import connections


def cache(s, d):
    profile = s.root.name
    if d.get("op") == "offline":
        if not s.client or d.get("profile") != profile:
            raise ValueError("请先连接自己的 Canvas 账号")
        connections.save({"OFFLINE_PROFILE": profile if d.get("enabled") is True else ""})
    if d.get("op") == "clear" and (
        not s.client or d.get("confirm") is not True or d.get("profile") != profile
    ):
        raise ValueError("请确认清理范围")
    if d.get("op") == "clear" and getattr(s, "index_busy", False):
        current = s.items.get(getattr(s, "index_task", {}).get("id"), {})
        if current.get("course") == d.get("course"):
            raise ValueError("请先在任务中心暂停课件索引，再清理该课程")
    groups = {}
    for x in list(s.items.values()):
        if x["kind"] != "f" or not re.fullmatch("[a-f0-9]{24}", x.get("rev", "")):
            continue
        p = s.root / x["rev"]
        if not p.is_file() or p.is_symlink():
            continue
        if d.get("op") == "clear" and x["course"] == d.get("course"):
            p.unlink()
            p.with_suffix(".pages.db").unlink(missing_ok=True)
            continue
        g = groups.setdefault(x["course"], {"count": 0, "size": 0})
        g["count"] += 1
        g["size"] += p.stat().st_size
    return dict(groups=groups, free=shutil.disk_usage(s.root).free, offline=os.getenv("OFFLINE_PROFILE") == profile)


def open_service(factory):
    try:
        obj = factory()
        if obj.client and obj.items and obj.s.get("synced"):
            obj.client.course_names = obj.s.get("courseNames", {})
            obj.refresh_needed = True
        else:
            obj.sync()
        return obj
    except (requests.ConnectionError, requests.Timeout):
        profile = os.getenv("OFFLINE_PROFILE", "")
        if os.getenv("MODE") != "live" or not re.fullmatch("live-[A-Za-z0-9_.-]+-[0-9]+", profile):
            raise
        path = Path("data") / profile
        if not any((path / name).is_file() for name in ("zhike.db","state.json")) or path.is_symlink():
            raise
        obj = factory(path)
        obj.offline = True
        return obj


def offline_export(s, d):
    """Write a self-contained, non-executable index of the selected courses."""
    from html import escape
    from urllib.parse import quote
    import tempfile
    import shutil
    import student

    if d.get("profile") != s.root.name or d.get("confirm") is not True or not d.get("ids"):
        raise ValueError("请确认导出的课程和账号")
    files = [s.get(i, "f") for i in dict.fromkeys(d["ids"])]
    base = student.root(s)
    base.mkdir(parents=True, exist_ok=True)
    out = Path(tempfile.mkdtemp(prefix="知课离线资料-", dir=base))
    html = ['<!doctype html><html lang="zh"><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width, initial-scale=1">',
            '<title>知课 · 离线资料</title><style>body{max-width:850px;margin:auto;padding:24px;'
            'font:16px/1.8 system-ui;overflow-wrap:anywhere;color:#243448}a{color:#08675e}'
            'section{border-top:1px solid #ccd6df;margin:24px 0}p{white-space:pre-wrap}</style>'
            '<h1>知课 · 离线资料</h1>']
    groups = {}
    for x in files:
        groups.setdefault(str(x.get("cid") or x["course"]), []).append(x)

    def link(path, label):
        return f'<a href="{quote(path.relative_to(out).as_posix())}">{escape(label)}</a>'

    try:
        for cid, group in groups.items():
            parts = student.course_path(s, group[0])
            folder = out.joinpath(*(student.safe(v) for v in parts))
            folder.mkdir(parents=True, exist_ok=True)
            html.append('<section><h2>' + escape(" / ".join(parts)) + '</h2>')
            for n, x in enumerate(group, 1):
                rev = x["rev"]
                src = s.root / rev
                if not re.fullmatch("[a-f0-9]{24}", rev) or src.is_symlink() or not src.is_file():
                    raise ValueError("缓存不完整，请重新准备离线资料")
                dst = folder / (str(n) + "-" + student.safe(x["name"]))
                with dst.open("xb") as f, src.open("rb") as raw:
                    shutil.copyfileobj(raw, f)
                html.append("<div>" + link(dst, x["name"]))
                note = student.note_path(s, x)
                if note.is_file():
                    copy = dst.with_name(dst.name + ".笔记.md")
                    shutil.copyfile(note, copy)
                    html.append(" · " + link(copy, "笔记"))
                html.append("</div>")
            labels = {"a": "作业", "g": "成绩", "n": "公告"}
            for x in list(s.items.values()):
                if x["kind"] in labels and str(x.get("cid") or x["course"]) == cid:
                    html.append("<details><summary>" + labels[x["kind"]] + " · " +
                                escape(x["name"]) + "</summary><p>" +
                                escape(str(x.get("due") or "") + "\n" + str(x.get("body") or "")) +
                                "</p></details>")
            html.append("</section>")
        (out / "index.html").write_text("\n".join(html) + "</html>", encoding="utf-8")
    except Exception:
        shutil.rmtree(out, ignore_errors=True)
        raise
    return dict(path=str(out / "index.html"), count=len(files))


def progress_cloud(s, d):
    import io
    import json
    import secrets
    import time
    import school
    import campus_files

    if not d.get("space") or d.get("profile") != s.root.name or d.get("confirm") is not True:
        raise ValueError("请确认云盘和 Canvas 账号")
    limit = 40 * 1024 ** 2
    with school.checked_space(d["space"]):
        folder = "知课学习记录"
        prefix = s.root.name + "-"
        if d["op"] == "push":
            bundle = d["bundle"]
            if bundle.get("profile") != s.root.name or bundle.get("format") != "zhike-progress-2":
                raise ValueError("学习记录账号不匹配")
            raw = json.dumps(bundle, ensure_ascii=False).encode()
            if len(raw) > limit:
                raise ValueError("备份超过 40 MB")
            school.ensure_directories("", [folder])
            name = prefix + time.strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(4) + ".json"
            school.upload_stream(folder, name, io.BytesIO(raw))
            return dict(saved=True)
        if d["op"] != "pull":
            raise ValueError("请选择备份或恢复")
        if not any(x["name"] == folder and x["folder"] for x in school.listing("pan", "")):
            raise ValueError("还没有学习记录备份")
        rows = [x for x in school.listing("pan", folder) if not x["folder"] and
                re.fullmatch(re.escape(prefix) + r"\d{8}-\d{6}-[0-9a-f]{8}\.json", x["name"])]
        if not rows:
            raise ValueError("没有当前账号的备份")
        latest = max(rows, key=lambda x: x["name"])
        with campus_files.remote(campus_files.source(latest["id"])) as r:
            raw = bytearray()
            for block in r.iter_content(65536):
                raw.extend(block)
                if len(raw) > limit:
                    raise ValueError("备份超过 40 MB")
        bundle = json.loads(raw)
        if bundle.get("profile") != s.root.name or bundle.get("format") != "zhike-progress-2":
            raise ValueError("学习记录账号不匹配")
        return dict(bundle=bundle)


def offline_courses(s, d):
    """Only pull into the app cache. Never remove a user's exported copies."""
    from student import queue
    if d.get("profile") != s.root.name:
        raise ValueError("课程账号已切换")
    rules = s.s.setdefault("offlineCourses", {})
    groups = {}
    for f in s.items.values():
        if f["kind"] != "f" or ("download" in f and not f["download"]):
            continue
        groups.setdefault(str(f.get("cid") or f["course"]), []).append(f)
    if d.get("op") == "set":
        keys = d["courses"]
        limit = int(d["limit"])
        if not keys or not all(k in groups for k in keys) or not 0 <= limit <= 102400 or d.get("confirm") is not True:
            raise ValueError("请重新选择要离线保存的课程")
        for k in keys:
            if limit:
                rules[k] = limit
            else:
                rules.pop(k, None)
        s.save()
    pending, summary = [], {}
    for k, files in groups.items():
        missing, used = [], 0
        for f in files:
            try:
                used += (s.root / f["rev"]).stat().st_size
            except FileNotFoundError:
                missing.append(f)
        needed = sum(f.get("size") or 0 for f in missing)
        limit = rules.get(k, 0)
        skipped = 0
        for f in missing:
            size = f.get("size")
            if not limit or not size or size + used > limit * 1048576:
                skipped += 1
                continue
            used += size
            if d.get("op") != "set" or k in keys:
                pending.append(f["id"])
        summary[k] = dict(limit=limit, missing=len(missing), bytes=needed, skipped=skipped)
    if pending and d.get("op") in ("set", "sync") and not getattr(s, "offline", False):
        queue(s, dict(ids=pending, cacheOnly=True, auto=True))
    return summary
