import local_data
import profile_store
import archive_jobs
from flask import (
    Response,
    Flask,
    request,
    jsonify,
    send_file,
    abort,
    send_from_directory,
)
from io import BytesIO
from threading import RLock
from copy import copy, deepcopy
import json, base64
from service import Service, uid
from intelligence import check, search, now
from documents import render
from skills import route
from guidance import events
import zipfile
from pathlib import Path
import requests

import connections, student, reader, codex_bridge
import desktop, workflows, re, time, threading, subprocess

app = Flask(__name__)
app.config.update(
    MAX_CONTENT_LENGTH=50 * 1024 * 1024, TRUSTED_HOSTS=["localhost", "127.0.0.1"]
)
s = None
lock = RLock()


server = None
index_stopping = threading.Event()


def command(action):
    if action == "open":
        desktop.open_page(True)
    elif action == "exit" and server:
        threading.Thread(target=server.shutdown, daemon=True).start()
    elif action == "snooze" and s:
        with lock:
            desktop.snooze(s)


def clock_worker():
    # Network sync and model calls can hold the writer lock for minutes.
    while True:
        if s is not None:
            try:
                desktop.remind_todos(s, command, lock)
            except OSError:
                app.logger.warning("无法保存待办提醒状态")
        time.sleep(3)


def refresh_courses(obj, profile=None):
    """Collect remotely without the writer lock. Commit only to the originating session."""
    with obj.sync_guard:
        with lock:
            if obj is not s or (profile is not None and profile != obj.root.name):
                raise ValueError("账号已更换，请刷新后重试")
            previous = obj.s.get("synced")
            source = copy(obj.client)
        rows = list(source.resources())
        with lock:
            if obj is not s:
                raise ValueError("账号已更换，请刷新后重试")
            if previous == obj.s.get("synced"):
                obj.apply_resources(rows, source)
                obj.client.course_names = obj.s["courseNames"]
                obj.client.course_terms = obj.s["terms"]


def index_courses(obj, ids):
    """Extract outside the writer lock and merge only unchanged revisions."""
    with lock:
        files = [dict(obj.get(i, "f")) for i in dict.fromkeys(ids)]
    changed = obj.parse_files(files)
    with lock:
        if obj is not s or any(obj.get(f["id"], "f")["rev"] != f["rev"] for f in files):
            raise ValueError("账号或资料已更换，请重新选择")
        if changed:
            for result in files:
                target = obj.items[result["id"]]
                if "parts" in target:
                    continue
                for key in ("parts", "indexed", "error"):
                    if key in result:
                        target[key] = result[key]
                    else:
                        target.pop(key, None)
            obj.save()
        return [obj.items[f["id"]].copy() for f in files]


def analysis_request(obj, item_id, upload=None):
    """Run parsing and inference on detached inputs; never overwrite a user's edits."""
    with lock:
        target = obj.items.get(item_id)
        if not target or target["kind"] not in (("a",) if upload is not None else ("a", "n")):
            raise PermissionError("无权访问")
        draft_before = deepcopy(obj.s.get("draft"))
        inputs = [item_id, *target.get("attachments", [])]
        original = {k: deepcopy(obj.items.get(k)) for k in inputs}
        model = obj.extractor()
        snapshot = copy(obj)
        snapshot.items = deepcopy({k: v for k, v in original.items() if v})
        snapshot.s = dict(items=snapshot.items, news=deepcopy(obj.s["news"]))
        snapshot.save = lambda: None
    result = snapshot.analyze(snapshot.items[item_id])
    if upload is not None:
        raw = upload.read()
        report = check(result, upload.filename, raw)
        draft = dict(id=item_id, rev=result["rev"], version=uid(),
                     name=Path(upload.filename).name, size=len(raw))
    with lock:
        from ai_gateway import check_cancelled
        check_cancelled()
        if (obj is not s or model != obj.extractor()
                or any(obj.items.get(k) != v for k, v in original.items())):
            raise ValueError("账号、模型或资料已更改，请刷新后重试")
        if upload is not None:
            if draft_before != obj.s.get("draft"):
                raise ValueError("已有更新的自查草稿，请重新选择文件")
            (obj.root / draft["version"]).write_bytes(raw)
            obj.s["draft"] = draft
            history = obj.s.setdefault("draftHistory", {}).setdefault(item_id, [])
            history.insert(0, dict(**draft, at=now().isoformat()))
        for key, item in snapshot.items.items():
            if "parts" in item and "error" not in item:
                obj.items[key].pop("error", None)
            obj.items[key].update(item)
        for event in snapshot.s["news"] if result["kind"] == "n" else []:
            if event["id"] == item_id and "changes" in event:
                for live in obj.s["news"]:
                    if live["id"] == item_id and live.get("body") == event.get("body"):
                        live.setdefault("changes", {}).update(event["changes"])
                        break
        obj.save()
        if upload is not None:
            return jsonify(**report, draft=draft)
        return jsonify(obj.public()["items"][item_id])


def advance_job(obj, job):
    """Keep workflow writes serialized, but release the lock for remote reads."""
    with lock:
        if obj is not s or job["status"] not in ("等待", "运行中"):
            return
        tool = job["lines"][len(job["log"])].split(" ", 1)[0]
        if (tool in workflows.WRITES and tool != "待办") or (tool == "同步" and not obj.client):
            return workflows.advance(obj, job)
        job.update(status="运行中", error="")
        obj.save()
        before = deepcopy(job)
        staged = deepcopy(job)
        view = copy(obj)
        view.s = deepcopy(obj.s)
        view.items = view.s["items"]
        view.save = lambda: None
        view.sync = lambda: refresh_courses(obj)
        baseline = obj.s.get("synced")
        model = obj.extractor()
        originals = {k: deepcopy(obj.items.get(k)) for k in job["ids"]}
        todos = deepcopy(obj.s.get("todos", {})) if tool == "待办" else None
    workflows.advance(view, staged)
    with lock:
        if (obj is not s or obj.s["jobs"].get(job["id"]) is not job
                or job != before):
            return
        if tool != "同步" and (baseline != obj.s.get("synced") or model != obj.extractor()
                or (todos is not None and todos != obj.s.get("todos", {}))
                or any(obj.items.get(k) != v for k, v in originals.items())):
            job.update(status="失败", error="任务执行期间资料或模型已更改，请重试")
        else:
            if staged["status"] != "失败":
                if tool in ("要求", "待办"):
                    for k in originals:
                        obj.items[k].update(view.items[k])
                if staged["status"] == "待确认":
                    token = staged["token"]
                    obj.s["pending"][token] = view.s["pending"][token]
                if tool == "资料":
                    for k, row in view.items.items():
                        live = obj.items.get(k)
                        if (live and row.get("parts") and "parts" not in live
                                and row["rev"] == live["rev"]):
                            live.update(parts=row["parts"], indexed=True)
                            live.pop("error", None)
            job.update(staged)
        obj.save()


def index_cached(obj):
    """One local document per tick. Do not fetch missing files or retry errors in a loop."""
    with lock:
        if (index_stopping.is_set() or obj is not s or getattr(obj, "index_busy", False)
                or obj.s.get("indexPaused")):
            return
        candidates = [dict(row) for row in obj.items.values()
                      if row["kind"] == "f" and "parts" not in row and not row.get("error")
                      and Path(row["name"]).suffix.lower() in {".pdf", ".pptx", ".docx", ".txt", ".md", ".csv"}
                      and re.fullmatch("[0-9a-f]{24}", row.get("rev", ""))]
        if not candidates:
            return
        candidates.sort(key=lambda r: r["id"] != obj.s.get("indexFirst"))
        obj.index_busy = True
        obj.index_task = task = dict(stop=threading.Event(), shutdown=index_stopping, pages=0)

    def run():
        try:
            for row in candidates:
                path = obj.root / row["rev"]
                if path.is_symlink() or not path.is_file() or path.stat().st_size > 32 * 1024 * 1024:
                    continue
                with lock:
                    if obj is not s:
                        return
                    if obj.items.get(row["id"]) != row:
                        continue
                    if task["stop"].is_set() or index_stopping.is_set():
                        return
                    task.update(id=row["id"], name=row["name"], pages=0)
                local = copy(obj)
                local.background_task = task
                local.client = None
                local.offline = True
                local.items = {row["id"]: row}
                if not local.parse_files([row]):
                    return
                with lock:
                    live = obj.items.get(row["id"])
                    if (obj is s and live and live["rev"] == row["rev"]
                            and "parts" not in live and path.is_file()):
                        for key in ("parts", "indexed", "error"):
                            if key in row:
                                live[key] = row[key]
                        if obj.s.get("indexFirst") == row["id"]:
                            obj.s.pop("indexFirst", None)
                        obj.save()
                        if "parts" in live:
                            path.with_suffix(".pages.db").unlink(missing_ok=True)
                return
        except (OSError, ValueError) as exc:
            app.logger.warning("本地索引中断: %s", type(exc).__name__)
        finally:
            with lock:
                obj.index_busy = False

    # Join the supervisor on exit; native work runs in the disposable child.
    threading.Thread(target=run, name="cached-document-index", daemon=False).start()


def worker():
    global s
    while True:
        delay = 5
        try:
            with lock:
                if s is None:
                    obj = local_data.open_service(Service)
                    obj.s.pop("nextSync", None)
                    s = obj
                current = s
                collect = not getattr(current, "offline", False) and desktop.sync_due(current)
            job = None
            failed = False
            if collect:
                try:
                    refresh_courses(current)
                except Exception as exc:
                    failed = True
                    app.logger.warning("后台同步失败: %s", type(exc).__name__)
            with lock:
                if current is not s:
                    continue
                if not getattr(s, "offline", False):
                    desktop.tick(s, command, collected=True, failed=failed)
                    archive_jobs.advance(current, lambda obj=current: s is obj)
                    workflows.schedule(s)
                    job = next(
                        (
                            j
                            for j in s.s.get("jobs", {}).values()
                            if j["status"] in ("等待", "运行中")
                        ),
                        None,
                    )
            if not job and current.client and not getattr(current, "offline", False):
                index_cached(current)
            if job:
                advance_job(current, job)
                delay = 0.2
        except Exception as exc:
            app.logger.warning("后台任务异常: %s", type(exc).__name__)
            delay = 60
        time.sleep(delay)


def dashboard(state):
    return dict(
        skills=workflows.registry(state),
        tools=workflows.TOOLS,
        jobs=list(reversed(list(state.get("jobs", {}).values()))),
        desktop=state.get("desktop", desktop.DEFAULT),
        error=state.get("desktopError", ""),
        snooze=state.get("snooze", ""),
        nextSync=state.get("nextSync"), notices=state.get("notices", []),
        nextReminder=desktop.next_reminder(state),
    )


@app.get("/campus-media/<key>")
def campus_media(key):
    import campus_files

    return campus_files.media(key)


@app.get("/health")
def health():
    return jsonify(service="zhike", ready=s is not None)


@app.before_request
def guard():
    if request.method == "POST" and request.headers.get("X-Canvas") != "local":
        abort(403)


@app.get("/")
def home():
    dist = Path(app.static_folder) / "dist"
    if (dist / "index.html").is_file():
        return send_from_directory(dist, "index.html", max_age=0)
    return "Build the interface first: python scripts/build_frontend.py", 503


@app.get("/assets/<path:name>")
def frontend_asset(name):
    response = send_from_directory(
        Path(app.static_folder) / "dist/assets", name, max_age=31536000
    )
    response.cache_control.immutable = True
    return response


@app.get("/drafts/<id>/<version>")
def saved_draft(id, version):
    obj = s
    if obj and id in obj.items and re.fullmatch("[a-f0-9]{24}", version):
        for item in obj.s.get("draftHistory", {}).get(id, []):
            if item["version"] == version and (obj.root / version).is_file():
                return send_file((obj.root / version).resolve(), as_attachment=True,
                                 download_name=item["name"], mimetype="application/octet-stream")
    abort(404)


def open_pdf(obj, key):
    import pymupdf
    if key.startswith("pan-"):
        import campus_files
        return pymupdf.open(stream=campus_files.pdf_bytes(key[4:]), filetype="pdf")
    if not obj.get(key, "f")["name"].lower().endswith(".pdf"):
        raise ValueError("请选择 PDF")
    return pymupdf.open(obj.cached_path(key), filetype="pdf")


@app.get("/reading/<id>/<int:number>")
def reading_page(id, number):
    import pymupdf
    obj = s
    if not obj or not id.startswith("pan-") and not obj.get(id, "f")["name"].lower().endswith(".pdf"):
        abort(404)
    with open_pdf(obj,id) as doc:
        page = doc[min(max(number, 1), len(doc)) - 1]
        edge = 220 if request.args.get("thumb") else 2200
        scale = min(2.5, edge / max(page.rect.width, page.rect.height, 1))
        image = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale).prerotate((request.args.get("rotation", 0, type=int) % 360 // 90) * 90))
        return Response(image.tobytes("png"), mimetype="image/png",
                        headers={"Cache-Control": "private, no-store"})


@app.get("/file/<id>")
def file(id):
    obj = s
    if obj is None or id not in obj.items:
        abort(404)
    f = obj.get(id, "f")
    try:
        path = obj.cached_path(id)
    except (requests.RequestException, OSError, ValueError):
        abort(502, "文件读取失败，请同步后重试")
    if obj is not s or path != obj.root / f["rev"]:
        abort(409)
    mime = {
        ".mp3": "audio/mpeg",
        ".ogg": "audio/ogg",
        ".m4a": "audio/mp4",
        ".wav": "audio/wav",
        ".mp4": "video/mp4",
        ".m4v": "video/mp4",
        ".mov": "video/quicktime",
        ".webm": "video/webm",
        ".ogv": "video/ogg",
        ".pdf": "application/pdf",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
    }.get(Path(f["name"]).suffix.lower(), "application/octet-stream")
    response = send_file(path.resolve(), download_name=f["name"], mimetype=mime, conditional=True)
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.get("/zip/<token>")
def export(token):
    if s is None or token not in s.s["pending"]:
        abort(404)
    return send_file(
        (s.root / (token + ".zip")).resolve(),
        as_attachment=True,
        download_name="Canvas.zip",
    )


@app.get("/export/<token>/<int:index>")
def export_entry(token, index):
    if s is None or s.s["pending"].get(token, {}).get("result", {}).get("zip") != token:
        abort(404)
    with zipfile.ZipFile(s.root / (token + ".zip")) as z:
        files = z.infolist()
        if index >= len(files):
            abort(404)
        return send_file(
            BytesIO(z.read(files[index])),
            mimetype="application/octet-stream",
            as_attachment=True,
            download_name=Path(files[index].filename).name,
        )


@app.get("/sample/<int:i>")
def sample(i):
    return send_file(
        BytesIO(render("研究背景\n实验结果" + ("" if i == 1 else "\n方法比较"))),
        download_name="错误.pdf" if i == 0 else "学号_姓名.pdf",
        as_attachment=True,
    )


@app.post("/api/<action>")
def api(action):
    global s
    try:
        d = request.get_json(silent=True) or {}
        chat_key = request.headers.get("X-Zhike-Task")
        if chat_key and re.fullmatch("[a-zA-Z0-9-]{8,80}",chat_key):
            codex_bridge.request_key.set(chat_key)
        else:
            codex_bridge.request_key.set(None)
        if action == "timetable":
            from timetable import schedule
            upload = request.files["file"]
            try:
                return jsonify(schedule(upload.filename, upload.read(5 * 1024 * 1024 + 1)))
            except Exception as exc:
                if isinstance(exc, ValueError) and str(exc).startswith(("请", "课表", "单次")):
                    raise
                raise ValueError("无法导入，请检查课表格式和开始时间") from exc
        if action == "receipt" and s:
            obj = s
            if not obj.client or getattr(obj, "offline", False):
                raise ValueError("请先连接 Canvas")
            a = obj.get(d["id"], "a")
            current = obj.client.submission(a)
            return jsonify(at=current.get("submitted_at"), state=current.get("workflow_state"),
                           attempt=current.get("attempt"), late=current.get("late"))
        if action == "accountHealth" and s:
            import school
            obj = s
            state = "离线" if getattr(obj, "offline", False) else "演示模式"
            if obj.client and not getattr(obj, "offline", False):
                try:
                    obj.client.call("users/self/profile").raise_for_status()
                    state = "已连接"
                except Exception:
                    state = "连接失败，请检查网络或令牌"
            results = {}
            for site in ("pan", "video"):
                if site not in school.sessions:
                    results[site] = school.states.get(site, "未连接")
                    continue
                try:
                    school.listing(site, "")
                    results[site] = "已连接"
                except Exception:
                    results[site] = "检查失败，请重新连接"
            return jsonify(canvas=state, **results)
        if action == "progressCloud" and s:
            return jsonify(local_data.progress_cloud(s, d))
        if action == "offlineExport" and s:
            return jsonify(local_data.offline_export(s, d))
        if action == "prefetch" and s:
            obj = s
            if obj.root.name != d.get("profile") or obj.get(d["id"], "f")["rev"] != d.get("rev"):
                raise ValueError("资料已更新，请刷新后重试")
            return jsonify(size=obj.cached_path(d["id"]).stat().st_size)
        if action == "offlineCourses" and s:
            with lock:
                return jsonify(local_data.offline_courses(s, d))
        if action == "cache" and s:
            with lock:
                return jsonify(local_data.cache(s, d))
        if s and getattr(s, "offline", False):
            if action == "sync":
                with lock:
                    obj = Service()
                    if obj.root != s.root:
                        raise ValueError("账号已更换，请重新连接 Canvas")
                    obj.sync()
                    s = obj
                    return jsonify(version=student.VERSION, **s.public())
            if action not in {"background", "pdfNav", "noted", "exit", "state", "storage", "calendar", "pageText", "notebook",
                              "migrateNotes", "noteHits", "fileHistory", "localHits", "parts", "read", "queue", "windowClosed",
                              "connections", "runtime", "dashboard", "board"}:
                raise ValueError("当前离线，请联网后同步课程")
        if action in ("analyze", "check"):
            with lock:
                if s is None:
                    s = local_data.open_service(Service)
                obj = s
                if getattr(obj, "offline", False):
                    raise ValueError("当前离线，请联网后同步课程")
            if action == "check":
                return analysis_request(obj, request.form["id"], request.files["file"])
            return analysis_request(obj, d["id"])
        if action == "sync" and s and s.client and not d.get("verify"):
            obj = s
            refresh_courses(obj, d.get("profile"))
            with lock:
                if obj is not s:
                    raise ValueError("账号已更换，请刷新后重试")
                return jsonify(version=student.VERSION, **obj.public())
        if action in ("index", "search") and s:
            obj = s
            files = index_courses(obj, d["ids"])
            if action == "search":
                return jsonify(search(files, d["q"], root=obj.root))
            with lock:
                if s is not obj:
                    raise ValueError("账号已更换，请刷新后重试")
                return jsonify(version=student.VERSION, **obj.public())
        if action == "fileHistory" and s:
            return jsonify(s.compare_file(d))
        if action == "migrateNotes" and s:
            return jsonify(student.migrate_notes(s, d))
        if action == "align" and s:
            with lock:
                return jsonify(student.align(s, d))
        if action == "studyAid" and s:
            return jsonify(student.study_aid(s, d))
        if action == "notebook" and s:
            return jsonify(student.notebook(s, d))
        if action == "pdfNav" and s:
            import pymupdf
            obj = s
            query = str(d.get("q","")).strip().casefold()
            with open_pdf(obj,d["id"]) as doc:
                outline = [dict(title=t, page=p, depth=l) for l,t,p in doc.get_toc() if 0 < p <= len(doc)]
                matches = []
                if query:
                    for page in doc:
                        text = " ".join(page.get_text(sort=True).split())
                        pos = text.casefold().find(query)
                        if pos >= 0:
                            matches.append(dict(page=page.number+1, title=text[max(0,pos-32):pos+len(query)+38]))
                return jsonify(outline=outline, matches=matches, count=len(doc))
        if action == "pageText" and s:
            import pymupdf
            obj = s
            with open_pdf(obj,d["id"]) as doc:
                page = min(max(int(d["page"]), 1), len(doc))
                sheet = doc[page - 1]
                lines = []
                for block in sheet.get_text("dict", flags=pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES).get("blocks", []):
                    for line in block.get("lines", []):
                        box = pymupdf.Rect(line["bbox"]) * sheet.rotation_matrix
                        text = "".join(span["text"] for span in line["spans"])
                        if text.strip() and not box.is_empty:
                            lines.append([text, box.x0 / sheet.rect.width, box.y0 / sheet.rect.height,
                                          box.width / sheet.rect.width, box.height / sheet.rect.height])
                return jsonify(count=len(doc), page=page, text=sheet.get_text(sort=True), lines=lines)
        if action == "noted" and s:
            obj = s
            return jsonify(ids=[f["id"] for f in list(obj.items.values()) if f["kind"]=="f" and student.note_path(obj,f).is_file()])
        if action == "noteHits" and s:
            return jsonify(student.note_hits(s, d["q"]))
        if action == "localHits" and s:
            # Search previously extracted pages only. Never download or call AI while typing.
            query = str(d.get("q", "")).strip().lower()
            matches = []
            if query:
                for x in list(s.items.values()):
                    if x["kind"] != "f":
                        continue
                    for loc, text in x.get("parts") or []:
                        pos = text.lower().find(query)
                        if pos >= 0:
                            matches.append((x["id"], loc, text[max(0, pos-24):pos+len(query)+36]))
                            break
                    if len(matches) >= 20:
                        break
            return jsonify(matches)
        if action == "gradeGroups" and s:
            return jsonify(student.grade_groups(s, str(d["cid"])))
        if action == "runtime":
            import runtime_manager

            return jsonify(runtime_manager.handle(d))
        if action == "panUpload":
            import school

            request.max_content_length = 2 * 1024**3 + 1024**2
            file = request.files["file"]
            if request.form.get("confirm") != "yes" or not file.filename:
                raise ValueError("请确认上传")
            with school.checked_space(request.form.get("expectedSpace")):
                return jsonify(
                    school.upload_stream(
                        request.form.get("folder", ""), file.filename, file.stream
                    )
                )
        if action == "archive" and s:
            with lock:
                return jsonify(archive_jobs.handle(s, d))
        if action == "background":
            with lock:
                obj = s
                if not obj or d.get("profile") != obj.root.name:
                    raise ValueError("账号已更换，请刷新")
                op = d.get("op")
                active = obj.index_task if getattr(obj, "index_busy", False) else {}
                if op in ("pause", "resume", "retry", "first"):
                    if op in ("first", "retry"):
                        f = obj.get(d["id"], "f")
                        if op == "retry":
                            f.pop("error", None)
                        obj.s["indexFirst"] = f["id"]
                    obj.s["indexPaused"] = op == "pause"
                    if op == "pause" and active:
                        active["stop"].set()
                    obj.save()
                files = [f for f in obj.items.values() if f["kind"] == "f"
                         and Path(f["name"]).suffix.lower() in {".pdf",".docx",".pptx",".txt",".md",".csv"}]
                failed = [dict(id=f["id"],name=f["name"],error=f["error"]) for f in files if f.get("error")]
                pending = []
                for f in files:
                    if "parts" in f or f.get("error") or not re.fullmatch("[0-9a-f]{24}",f.get("rev","")):
                        continue
                    path = obj.root / f["rev"]
                    if path.is_file() and not path.is_symlink() and path.stat().st_size <= 32*1024*1024:
                        pending.append(dict(id=f["id"],name=f["name"]))
                return jsonify(paused=bool(obj.s.get("indexPaused")),name=active.get("name"),
                               pages=active.get("pages",0),indexed=sum("parts" in f for f in files),
                               pending=pending,failed=failed)
        if action == "school":
            import school

            return jsonify(school.handle(s, d))
        if action == "agentConfig":
            return jsonify(mcpServers={"zhike": codex_bridge.server()})
        if action == "codex":
            if d.get("op") == "cancel":
                return jsonify(codex_bridge.cancel(d["key"]))
            return jsonify(codex_bridge.manage(d))
        if action == "release":
            return jsonify(
                currentVersion=student.VERSION, **student.releases(d.get("install"))
            )
        if action in (
            "queue",
            "storage",
            "calendar",
            "tutor",
            "read",
            "mathText",
        ):
            obj = s
            if obj is None:
                return jsonify(error="课程数据尚未就绪，请稍后重试"), 503
            if action == "queue":
                if obj is not s or d.get("profile", obj.root.name) != obj.root.name:
                    raise ValueError("账号已更换，请刷新后重试")
                return jsonify(student.queue(obj, d))
            if action == "calendar":
                return jsonify(student.calendar(obj))
            if action == "mathText":
                return jsonify(html=reader.markdown(d["text"][:32000]))
            if action == "read":
                f = obj.get(d["id"], "f")
                try:
                    return jsonify(
                        reader.preview(f["name"], obj.file(f["id"]), d.get("member"))
                    )
                except (ValueError, PermissionError):
                    raise
                except Exception:
                    raise ValueError("无法解析此文件，请下载原件查看")
            if action == "storage":
                with lock:
                    return jsonify(student.storage(obj, d))
            if d.get("ids"):
                index_courses(obj, [i for i in dict.fromkeys(d["ids"])
                                    if obj.items.get(i, {}).get("kind") == "f"][:12])
            return jsonify(student.tutor(obj, d, lock))
        if action == "taskRoutes":
            with lock:
                connections.save_routes(d)
                return jsonify(ok=True)
        if action == "connections":
            if not d:
                with lock:
                    return jsonify(connections.public())
            if d.get("section") == "ai" and d.get("op"):
                if d.get("op") == "profile" and d.get("test"):
                    return jsonify(ok=True, model=connections.model_label(),
                                   message=connections.manage_model_profiles(d))
                with lock:
                    message = connections.manage_model_profiles(d)
                    return jsonify(ok=True, model=connections.model_label(), message=message)
            if d.get("section") == "canvas" and not d.get("test"):
                with lock:
                    if connections.manage_canvas(d):
                        s = None
                return jsonify(ok=True)
            values = connections.candidate(d)
            if d.get("test"):
                return jsonify(message=connections.probe(values))
            with lock:
                connections.save_connection(values, bool(d.get("protected")))
            return jsonify(ok=True, model=connections.model_label())
        if action == "videoTools":
            if not s or not s.client:
                raise ValueError("请先连接 Canvas")
            return jsonify(s.client.video_tools(str(d["cid"])))
        if action == "dashboard" and s and s.db.exists():
            return jsonify(dashboard(profile_store.read(s.db, dashboard=True)))
        if action == "validateSkill":
            return jsonify(plan="\n".join(workflows.validate(d["plan"])))
        if action == "generate":
            return jsonify(workflows.generate(d["q"]))
        if action == "chat" and re.match(
            r"^(请|帮我|请帮我)?((创建|生成|新建|设计)(一个)?(技能|skill)|规划任务[:：])", d["q"], re.I
        ):
            return jsonify(op="skill", draft=workflows.generate(d["q"]), ids=[])
        if action == "chat" and s and re.match(r"^(运行|执行)(技能)?", d["q"]):
            name = re.sub(r"^(运行|执行)(技能)?", "", d["q"]).strip(" ：:「」")
            if name in workflows.registry(s.s):
                return jsonify(op="run", name=name, ids=[])
        if action in ("chat", "rank", "answer") and d.get("staged"):
            # Service.save atomically replaces this file. A query can read the
            # last completed snapshot even while a large scan holds the writer lock.
            if s is None or not s.db.exists():
                raise ValueError("请先同步课程")
            snapshot = copy(s)
            snapshot.s = profile_store.read(snapshot.db)
            snapshot.items = snapshot.s["items"]
            if action == "answer":
                for i in d["ids"]:
                    snapshot.get(i, "f")
                return Response(
                    events(snapshot, d["q"], d["ids"], d.get("extend") is True, codex_bridge.request_key.get()),
                    mimetype="application/x-ndjson",
                    headers={"Cache-Control": "no-store"},
                )
            if action == "rank":
                files = [snapshot.get(i, "f") for i in d["ids"]]
                return jsonify(search(files, d["q"], root=snapshot.root))
            return jsonify(route(snapshot, d["q"], d["context"], staged=True))
        with lock:
            first = s is None
            if first:
                s = local_data.open_service(Service)
            if action == "windowClosed":
                keep = s.s.get("desktop", {}).get("enabled") or any(
                    x["enabled"] and x["minutes"]
                    for x in s.s.get("skills", {}).values()
                )
                response = jsonify(background=bool(keep))
                if not keep:
                    response.call_on_close(lambda: command("exit"))
                return response
            if action == "cloudFile":
                key = d["key"]
                if re.fullmatch(r"f[0-9]+(?:-[0-9]+)?", key):
                    name = s.get(key, "f")["name"]
                    content = s.cached_path(key).resolve()
                elif (
                    re.fullmatch(r"[a-f0-9]{24}", key)
                    and s.s["pending"].get(key, {}).get("result", {}).get("zip") == key
                ):
                    name = "Canvas-" + key[:8] + ".zip"
                    content = (s.root / (key + ".zip")).resolve()
                else:
                    raise PermissionError("请重新选择已授权的资料或已生成的压缩包")
                response = send_file(
                    content,
                    as_attachment=True,
                    download_name=name,
                    mimetype="application/octet-stream",
                    conditional=False,
                )
                response.headers["X-ZhiKe-Name"] = base64.b64encode(
                    name.encode("utf8")
                ).decode("ascii")
                response.headers["Cache-Control"] = "no-store"
                return response
            if action == "testNotice":
                try:
                    desktop.start_tray(command)
                    desktop.deliver(s, "知课测试提醒 · 通知通道已响应")
                except (ValueError, OSError, subprocess.SubprocessError) as exc:
                    raise ValueError("发送失败，请检查系统通知权限和桌面会话") from exc
                finally:
                    s.save()
                return jsonify(ok=True)
            if action == "settings":
                try:
                    return jsonify(desktop.configure(s, d, command))
                except subprocess.SubprocessError as exc:
                    raise ValueError("桌面设置失败，请核对系统权限") from exc
            if action == "snooze":
                desktop.snooze(s)
                return jsonify(ok=True)
            if action == "exit":
                response = jsonify(ok=True)
                response.call_on_close(lambda: command("exit"))
                return response
            if action == "skill":
                workflows.manage(s, d)
                return jsonify(dashboard(s.s))
            if action == "run":
                return jsonify(workflows.enqueue(s, d))
            if action == "job":
                j = s.s["jobs"][d["id"]]
                if d["op"] == "retry" and j["status"] == "失败":
                    j.update(status="等待", error="")
                elif d["op"] == "cancel" and j["status"] not in ("完成", "已取消"):
                    j["status"] = "已取消"
                    if j.get("token"):
                        s.s["pending"].pop(j["token"], None)
                else:
                    raise ValueError("任务状态已改变，请刷新")
                s.save()
                return jsonify(j)
            if action == "retry":
                p = s.s["pending"][d["token"]]
                return jsonify(
                    s.prepare(p["op"], p["result"]["failedIds"], p["params"])
                )
            if action == "dashboard":
                return jsonify(dashboard(s.s))
            if action == "filePreview":
                f = s.get(d["id"], "f")
                ext = Path(f["name"]).suffix.lower()
                if ext == ".zip":
                    with zipfile.ZipFile(s.cached_path(d["id"])) as z:
                        return jsonify([["压缩包目录", "\n".join(z.namelist()[:500])]])
                if ext in (".docx", ".pptx"):
                    from documents import pages
                    from itertools import islice

                    return jsonify(list(islice(pages(f["name"], s.file(d["id"])), 300)))
                if ext in (
                    ".md",
                    ".csv",
                    ".txt",
                    ".py",
                    ".js",
                    ".java",
                    ".c",
                    ".cpp",
                    ".h",
                    ".json",
                    ".xml",
                    ".sql",
                    ".ipynb",
                    ".log",
                    ".ts",
                    ".html",
                    ".css",
                ):
                    with s.cached_path(d["id"]).open("rb") as source:
                        raw = source.read(512000)
                    return jsonify(
                        [["文本预览 · 最多 500 KB", raw.decode("utf-8-sig", "replace")]]
                    )
                return jsonify([])
            if action == "manifest":
                token = d["token"]
                if s.s["pending"].get(token, {}).get("result", {}).get("zip") != token:
                    raise PermissionError("请先确认导出")
                with zipfile.ZipFile(s.root / (token + ".zip")) as z:
                    return jsonify([Path(x).name for x in z.namelist()])
            if action == "preview":
                p = s.s["pending"].get(d["token"])
                if not p or "result" in p:
                    raise ValueError("确认已失效")
                return jsonify(token=d["token"], preview=p)
            if action == "sync":
                s.sync(d.get("update"), verify=d.get("verify") is True)
            elif action == "state":
                if not first and not s.items and not getattr(s,"offline",False):
                    s.sync()
            elif action == "index":
                s.index(d["ids"])
            elif action == "search":
                return jsonify(search(s.index(d["ids"]), d["q"], root=s.root))
            elif action == "parts":
                return jsonify(s.get(d["id"], "f").get("parts", []))
            elif action == "chat":
                return jsonify(route(s, d["q"], d["context"]))
            elif action == "prepare":
                return jsonify(s.prepare(d["op"], d["ids"], d["params"]))
            elif action == "cancel":
                if "result" not in s.s["pending"].get(d["token"], {}):
                    workflows.settle(s, d["token"], "已取消")
                    s.s["pending"].pop(d["token"], None)
                    s.save()
            elif action == "confirm":
                result = s.confirm(d["token"], d["preview"])
                workflows.settle(s, d["token"], "完成")
                return jsonify(result)
            else:
                raise ValueError("未知操作")
            return jsonify(version=student.VERSION, **s.public())
    except PermissionError as e:
        return jsonify(error=str(e)), 403
    except requests.RequestException as e:
        return jsonify(
            error="连接失败，请核对平台记录与配置："
            + type(e).__name__
            + (str(e.response.status_code) if e.response is not None else "")
        ), 502
    except (ValueError, KeyError, TypeError, OSError, zipfile.BadZipFile) as e:
        return jsonify(
            error=str(e) if isinstance(e, ValueError) else "参数缺失或记录不可用"
        ), 400


if __name__ == "__main__":
    import sys
    from werkzeug.serving import make_server

    try:
        local = requests.Session()
        local.trust_env = False
        running = (
            local.get(desktop.URL + "/health", timeout=1).json().get("service")
            == "zhike"
        )
    except (requests.RequestException, ValueError):
        running = False
    if running:
        if "--open" in sys.argv:
            desktop.open_page()
        sys.exit(0)
    server = make_server("127.0.0.1", 5178, app, threaded=True)
    if sys.stdout:
        print(desktop.URL, flush=True)
    threading.Thread(target=worker, daemon=True).start()
    threading.Thread(target=clock_worker, daemon=True).start()
    if "--open" in sys.argv:
        desktop.open_page()
    try:
        server.serve_forever()
    finally:
        index_stopping.set()
        desktop.stop_tray()
