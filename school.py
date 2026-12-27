"""Dedicated interactive school sessions. Never read the user's existing browser profile."""

import json, subprocess, os, shutil, sysconfig, threading, time
from pathlib import Path
from contextvars import ContextVar
from contextlib import contextmanager
from urllib.parse import urlsplit, quote
import requests
import profile_store
from student import safe, root, course_path

PAN = "https://pan.sjtu.edu.cn"
VIDEO = "https://v.sjtu.edu.cn"
BASE = VIDEO + "/jy-application-resourcemanage/v1/"
LOGIN = {
    "pan": PAN + "/web/desktop/personalSpace",
    "video": "https://oc.sjtu.edu.cn/accounts/1/external_tools/3136?launch_type=global_navigation",
}
sessions = {}
states = {}
guard = threading.RLock()
OPENING = "正在打开登录窗口"
PENDING = (OPENING, "正在登录")


def browser_env():
    # Optional user-local runtime for Linux/WSL without system-wide packages.
    arch = sysconfig.get_config_var("MULTIARCH")
    if os.name == "nt" or not arch:
        return None
    libs = Path.home() / ".local/share/zhike/browser/usr/lib" / arch
    if not libs.is_dir():
        return None
    paths = [str(libs), os.environ.get("LD_LIBRARY_PATH", "")]
    return dict(os.environ, LD_LIBRARY_PATH=os.pathsep.join(filter(None, paths)))


REPAIR = "未能启动校园登录浏览器，请下载或修复登录组件。"


def login_error(error):
    detail = str(error)
    if "Missing X server" in detail or "XServer" in detail:
        return "无法显示登录窗口，请使用图形桌面或启用 WSLg。"
    if "net::ERR_" in detail or "Page.goto" in detail:
        return "学校登录页加载失败，请检查网络连接后重试。"
    if "closed" in detail and "launch" not in detail:
        return "登录已取消"
    return REPAIR


def candidates():
    if os.name == "nt":
        for name in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
            if os.getenv(name):
                for rel in (
                    "Microsoft/Edge/Application/msedge.exe",
                    "Google/Chrome/Application/chrome.exe",
                ):
                    path = Path(os.environ[name]) / rel
                    if path.is_file():
                        yield str(path)
    else:
        for name in ("google-chrome", "chromium", "chromium-browser"):
            if shutil.which(name):
                yield shutil.which(name)
    yield None  # Playwright-managed browser, including custom cache paths
    if os.name != "nt" and not os.getenv("PLAYWRIGHT_BROWSERS_PATH"):
        for path in sorted(
            (Path.home() / ".cache/ms-playwright").glob(
                "chromium-*/chrome-linux*/chrome"
            ),
            reverse=True,
        ):
            yield str(path)


def launch(pw, probe=False):
    for exe in dict.fromkeys(candidates()):
        try:
            return pw.chromium.launch(
                headless=probe,
                executable_path=exe or pw.chromium.executable_path,
                chromium_sandbox=True,
                env=browser_env(),
                timeout=15000,
            )
        except Exception as exc:
            failure = exc
            if login_error(exc) != REPAIR:
                raise
    raise failure


def windows_node():
    bundled = Path(__file__).resolve().parent / "native/windows/node.exe"
    return str(bundled) if bundled.is_file() else shutil.which("node.exe")


def windows_login(site):
    """WSL: keep the isolated Windows browser session off the network and disk IPC."""
    if not (os.getenv("WSL_DISTRO_NAME") or os.getenv("WSL_INTEROP")) or not windows_node():
        return False
    import playwright
    # AppRun clears WSL_DISTRO_NAME to keep Linux paths and the GTK shell.
    # Use the host browser independently when WSL interop is available.
    if (Path(__file__).resolve().parent / "native/wsl_interop.py").is_file():
        from native.wsl_interop import launch as windows_process
    else:
        from desktop import windows_process

    def win(path):
        return subprocess.check_output(
            ["wslpath", "-w", str(path)], text=True, timeout=5
        ).strip()

    opened = False
    try:
        cmd = [
            windows_node(),
            win(Path(__file__).resolve().parent / "native/windows/login.cjs"),
            win(
                (Path(__file__).resolve().parent / "native/windows/package")
                if (Path(__file__).resolve().parent / "native/windows/package").exists()
                else Path(playwright.__file__).parent / "driver/package"
            ),
            site,
            LOGIN.get(site, ""),
            BASE,
        ]
        with windows_process(
            subprocess.Popen,
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            encoding="utf8",
        ) as child:
            for line in child.stdout:
                value = json.loads(line)
                if value == "open":
                    opened = True
                    if site not in ("probe", "scan"):
                        states[site] = "正在登录"
                elif value == "loaded":
                    continue
                elif opened and value:
                    with guard:
                        sessions[site] = value
                        states[site] = "已连接"
            if opened and site not in ("probe", "scan") and states[site] == "正在登录":
                states[site] = (
                    "学校登录页加载失败，请重试。"
                    if child.wait()
                    else "登录已取消或超时"
                )
    except (OSError, subprocess.SubprocessError, ValueError):
        if opened and site not in ("probe", "scan"):
            states[site] = "登录窗口异常退出，请重试。"
    return opened


def clear_session(site):
    import campus_files

    with guard:
        sessions.pop(site, None)
        states.pop(site, None)
        for key, handle in list(campus_files.handles.items()):
            if handle[1] == site:
                campus_files.handles.pop(key)


def sign_in(site):
    if site not in LOGIN:
        raise ValueError("未知站点")
    with guard:
        if states.get(site) in PENDING:
            return
        clear_session(site)
        states[site] = OPENING
    threading.Thread(target=interactive, args=(site,), daemon=True).start()


def interactive(site):
    try:
        from playwright.sync_api import sync_playwright

        if windows_login(site):
            return
        with sync_playwright() as pw:
            browser = launch(pw)
            context = browser.new_context()
            found = []
            quota = []

            def observe(response):
                if not response.ok:
                    return
                u = urlsplit(response.url)
                if (
                    site == "pan"
                    and u.scheme == "https"
                    and u.netloc == "pan.sjtu.edu.cn"
                    and u.path == "/user/v1/space/1"
                ):
                    usage = response.json()
                    if (
                        usage.get("hasPersonalSpace")
                        and str(usage.get("capacity", "")).isdigit()
                    ):
                        quota.append(int(usage["capacity"]))
                if (
                    site == "pan"
                    and u.scheme == "https"
                    and u.netloc == "pan.sjtu.edu.cn"
                    and u.path == "/user/v1/space/1/personal"
                ):
                    info = response.json()
                    if all(
                        info.get(k) for k in ("libraryId", "spaceId", "accessToken")
                    ):
                        found.append(info)
                if site == "video" and response.url.startswith(BASE):
                    token = response.request.header_value("jwt-token")
                    if token:
                        found.append(token)

            context.on("response", observe)
            page = context.new_page()
            page.bring_to_front()
            states[site] = "正在登录"
            page.goto(LOGIN[site], wait_until="commit", timeout=60000)
            end = time.monotonic() + 420
            while context.pages and time.monotonic() < end and not found:
                context.pages[-1].wait_for_timeout(350)
            if site == "pan" and found:
                for _ in range(10):
                    if quota or not context.pages:
                        break
                    context.pages[-1].wait_for_timeout(250)
                if quota:
                    found[-1]["quota"] = quota[-1]
            browser.close()
            with guard:
                if found:
                    sessions[site] = found[-1]
                    states[site] = "已连接"
                else:
                    states[site] = "登录已取消或超时"
    except Exception as error:
        states[site] = login_error(error)


_archive_session = ContextVar("archive_session", default=None)


@contextmanager
def checked_space(expected):
    session = auth("pan")
    if expected is not None and session["spaceId"] != expected:
        raise ValueError("云盘账号已变更，请重新选择")
    token = _archive_session.set(session)
    try:
        yield
    finally:
        _archive_session.reset(token)


def auth(site):
    if site == "pan" and _archive_session.get() is not None:
        if sessions.get(site) is not _archive_session.get():
            raise ValueError("云盘账号已切换，请重新确认")
        return _archive_session.get()
    if site not in sessions:
        raise ValueError("请先登录学校账号")
    return sessions[site]


def cloud_url(kind, path):
    info = auth("pan")
    if any(x in (".", "..") or "\\" in x for x in path.split("/")):
        raise ValueError("目录无效")
    return (
        PAN
        + "/api/v1/"
        + kind
        + "/"
        + quote(info["libraryId"], safe="")
        + "/"
        + quote(info["spaceId"], safe="")
        + ("/" + quote(path) if path else "")
    )


def cloud_request(method, kind, path, params, **kwargs):
    with guard:
        session = auth("pan")
        url = cloud_url(kind, path)
    r = requests.request(
        method,
        url,
        params=dict(params, access_token=session["accessToken"]),
        timeout=40,
        allow_redirects=False,
        **kwargs,
    )
    if r.status_code == 401:
        with guard:
            if sessions.get("pan") is session:
                clear_session("pan")
                states["pan"] = "云盘登录已过期，请重新登录"
        raise ValueError("云盘登录已过期，请重新登录")
    if r.status_code not in (200, 201, 204):
        raise ValueError("云盘请求未完成，请重新登录或检查目录权限")
    return r.json() if r.content else {}


def video_api(endpoint, **params):
    r = requests.get(
        BASE + endpoint,
        params=params,
        headers={
            "jwt-token": auth("video"),
            "Referer": VIDEO + "/jy-application-resourcemanage-ui/",
        },
        timeout=30,
        allow_redirects=False,
    )
    r.raise_for_status()
    v = r.json()
    if v.get("status", 200) not in (0, 200):
        raise ValueError("录播服务拒绝访问，请重新登录或检查课程权限")
    return v.get("data") or v.get("result") or {}


def listing(site, folder):
    result = []
    if site == "pan":
        seen = set()
        params = {"limit": 100}
        while True:
            page = cloud_request("GET", "directory", folder, params)
            for entry in page["contents"]:
                name = entry["name"]
                # SJTU Pan can encode byte counts as decimal strings.
                size = entry.get("size")
                if isinstance(size, str) and size.isdecimal():
                    size = int(size)
                result.append(
                    dict(
                        id=(folder + "/" if folder else "") + name,
                        name=name,
                        folder=entry["type"] in ("dir", "directory", "folder"),
                        size=size if type(size) is int and size >= 0 else None,
                    )
                )
            marker = page.get("nextMarker")
            if not marker:
                break
            if marker in seen:
                raise ValueError("目录分页重复")
            seen.add(marker)
            params["marker"] = marker
    elif site == "video":
        if folder and not folder.isdecimal():
            raise ValueError("课程编号无效")
        seen = set()
        for n in range(1, 1001):
            params = {
                "page.pageIndex": n,
                "page.pageSize": 100,
                "page.orders[0].asc": "false",
                "page.orders[0].field": "courBeginTime" if folder else "updateTime",
            }
            if folder:
                params.update(teclIds=folder, schoolOpenStatusFlag="false")
            page = video_api(
                "subject_vod_list_new" if folder else "group_subject_vod_list/t-1",
                **params,
            )
            before = len(result)
            for entry in page["records"]:
                key = (
                    (entry.get("id") or entry.get("courseId") or entry.get("courId"))
                    if folder
                    else entry.get("teclId")
                )
                if not key or key in seen:
                    continue
                seen.add(key)
                label = (
                    entry.get("subjName")
                    or entry.get("teclName")
                    or entry.get("courName")
                    or str(key)
                )
                date = entry.get("courBeginTime") or entry.get("beginTime") or ""
                result.append(
                    dict(
                        id=str(key),
                        name=(label + " " + date).strip(),
                        folder=not folder,
                    )
                )
            if (
                len(result) == before
                or len(page["records"]) < 100
                or n >= int(page.get("pages") or 1000)
            ):
                break
    else:
        raise ValueError("未知站点")
    return result


def stamp(ms):
    sec, ms = divmod(int(ms), 1000)
    return f"{sec // 3600:02}:{sec // 60 % 60:02}:{sec % 60:02},{ms:03}"


def transcript(key):
    for original in ("false", "true"):
        rows = video_api("course/ai/translate/" + key, useOriginal=original).get(
            "beforeAssemblyList"
        )
        if rows:
            return rows
    raise ValueError("学校未提供字幕")


def subtitles(key):
    return "\n".join(
        f"{n}\n{stamp(x['bg'])} --> {stamp(x['ed'])}\n{x['res']}\n"
        for n, x in enumerate(transcript(key), 1)
    )


def media_url(row):
    url = next(
        (
            row.get(k)
            for k in ("imageUrl", "pptImgUrl", "url", "playUrl", "rtmpUrlHdv")
            if row.get(k)
        ),
        "",
    )
    u = urlsplit(url)
    if u.scheme != "https" or not (u.hostname or "").endswith(".sjtu.edu.cn"):
        raise ValueError("没有可用的校内媒体地址")
    return url


def slides(key, dest, progress):
    import pymupdf as fitz
    from concurrent.futures import ThreadPoolExecutor

    docs = video_api("course/ai/ppt", courseId=key).get("docList") or []
    if not docs:
        raise ValueError("学校未提供课件截图")

    def image(row):
        r = requests.get(media_url(row), timeout=30, allow_redirects=False)
        if r.status_code != 200:
            raise ValueError("课件图片读取失败")
        return r.content

    with fitz.open() as pdf, ThreadPoolExecutor(max_workers=4) as pool:
        for start in range(0, len(docs), 8):
            for i, raw in enumerate(
                pool.map(image, docs[start : start + 8]), start + 1
            ):
                pix = fitz.Pixmap(raw)
                page = pdf.new_page(width=pix.width, height=pix.height)
                page.insert_image(page.rect, stream=raw)
                progress(f"{i}/{len(docs)} 页")
        pdf.save(dest)


def tracks(key):
    rows = video_api("course_vod_urls_new", courseId=key).get("courseVodViewList") or []
    if not rows:
        raise ValueError("暂无回放或没有观看权限")
    return [media_url(row) for row in rows]


def archive_folder(s, d):
    folder = d["folder"]
    item = s.get(d["id"], "f")
    layout = d.get("layout")
    raw = (item.get("folder") or "") if layout == "tree" else (
        item.get("category") or "其他" if layout == "type" else ""
    )
    return ensure_directories(folder, raw.split("/"))


def ensure_directories(folder, components):
    from campus_files import valid

    if folder:
        valid(folder)
    for component in filter(None, components):
        name = safe(component)
        target = "/".join(filter(None, (folder, name)))
        match = next((r for r in listing("pan", folder) if r["name"] == name), None)
        if match and not match["folder"]:
            raise ValueError("目标位置有同名文件，请更换归档方式")
        if not match:
            cloud_request("PUT", "directory", target, {"conflict_resolution_strategy": "ask"}, json={})
        folder = target
    return folder


def course_directory(s, d):
    if (d.get("confirm") is not True or not d.get("expectedSpace")
            or d.get("expectedProfile") != s.root.name):
        raise ValueError("请重新确认课程与云盘账号")
    item = s.get(d["id"], "f")
    key = str(item.get("cid") or item["course"])
    if d["course"] != key:
        raise ValueError("课程已变更，请刷新")
    with checked_space(d["expectedSpace"]):
        return {"folder": ensure_directories(d["folder"], course_path(s, item))}


def archive_copy(s, folder, file_id):
    """Recover after interrupted confirmation or loss of local archive receipts."""
    from campus_files import source, remote
    from pathlib import PurePosixPath

    f = s.get(file_id, "f")
    name = safe(f["name"])
    path = s.cached_path(file_id)
    length = path.stat().st_size
    entries = {x["name"]: x for x in listing("pan", folder)}
    stem, ext = PurePosixPath(name).stem, PurePosixPath(name).suffix
    free = None
    for n in range(1000):
        suffix = f" ({n}){ext}"
        candidate = name if not n else stem[:max(1, 115 - len(suffix))] + suffix
        row = entries.get(candidate)
        if not row:
            if free is None:
                free = candidate
            continue
        if row["folder"] or row.get("size") not in (None, length, str(length)):
            continue
        with remote(source(row["id"])) as response, path.open("rb") as original:
            offset = 0
            for block in response.iter_content(262144):
                if original.read(len(block)) != block:
                    break
                offset += len(block)
            else:
                if offset == length:
                    return {"ok": True, "skipped": True}
    if free:
        with path.open("rb") as stream:
            return upload_stream(folder, free, stream)
    raise ValueError("目录中同名版本过多，请更换目录")


def upload(s, folder, file_id):
    f = s.get(file_id, "f")
    name = safe(f["name"])
    with s.cached_path(file_id).open("rb") as stream:
        return upload_stream(folder, name, stream)


def upload_stream(folder, name, stream):
    length = stream.seek(0, 2)
    stream.seek(0)
    path = (folder + "/" if folder else "") + safe(name)
    size = 4 * 1024 * 1024
    if not length:
        raise ValueError("空文件不能分片上传")
    nums = list(range(1, (length + size - 1) // size + 1))
    params = {"conflict_resolution_strategy": "rename"}
    ctx = cloud_request(
        "POST",
        "file",
        path,
        dict(params, multipart="null"),
        json={"partNumberRange": nums},
    )
    host = ctx["domain"]
    if not host.endswith((".sjtu.edu.cn", ".myqcloud.com", ".tencentcos.cn")) or any(
        c in host for c in "/:@"
    ):
        raise ValueError("云盘存储地址不可用")
    for n in nums:
        headers = ctx["parts"][str(n)]["headers"]
        r = requests.put(
            "https://" + host + ctx["path"],
            params={"uploadId": ctx["uploadId"], "partNumber": n},
            headers=headers,
            data=stream.read(size),
            allow_redirects=False,
            timeout=90,
        )
        if not 200 <= r.status_code < 300:
            raise ValueError("云盘分片上传失败")
    cloud_request("POST", "file", ctx["confirmKey"], dict(params, confirm="null"))
    return {"ok": True}


jobs = []


video_owner = None


def video_jobs(s):
    with guard:
        if video_owner == s.db:
            return [j.copy() for j in jobs]
        rows = profile_store.transfer_state(s.db, "recordings", [])
        for row in rows:
            if row["state"] in ("排队中", "下载中"):
                row.update(state="暂停", progress="上次下载中断，请登录后继续")
        return rows


def batch(s, entries, types, folder=""):
    global video_owner
    from downloads import fetch

    base = root(s) / "课程录屏"
    base.mkdir(parents=True, exist_ok=True)
    if not base.resolve().is_relative_to(root(s)):
        raise ValueError("目录无效")
    with guard:
        if any(j["state"] in ("排队中", "下载中") for j in jobs):
            raise ValueError("请等待当前批次完成")
        pending = [
            dict(id=e["id"], name=e["name"], kind=k, folder=folder,
                 state="排队中", progress="")
            for e in entries for k in types
        ]
        keys = {(j["id"], j["kind"]) for j in pending}
        history = video_jobs(s) if s else []
        rows = pending + [j for j in history if (j["id"], j["kind"]) not in keys
                          and j["state"] != "已保存"]
        if s:
            profile_store.save_transfers(s.db, "recordings", rows)
        video_owner = s.db if s else None
        jobs[:] = rows
        session = sessions.get("video")

    def run():
        for j in pending:
            j["state"] = "下载中"
            key = j["id"]

            def progress(v):
                j.update(progress=v)

            try:
                if sessions.get("video") is not session:
                    raise ValueError("录屏账号已切换，请重新选择")
                stem = safe(j["name"]) + "-" + key
                kind = j["kind"]
                urls = tracks(key) if kind == "录像" else [None]
                for n, url in enumerate(urls, 1):
                    suffix = {"录像": f"-机位{n}.mp4", "课件": ".pdf", "字幕": ".srt"}[
                        kind
                    ]
                    dest = base / (stem + suffix)
                    if dest.exists():
                        if not dest.is_file() or dest.is_symlink():
                            raise ValueError("目标文件不可用")
                        continue
                    tmp = dest.with_name(dest.name + ".part")
                    if (
                        tmp.is_symlink()
                        or tmp.with_name(tmp.name + ".validator").is_symlink()
                    ):
                        raise ValueError("目标无效")
                    if kind == "录像":
                        fetch(
                            url,
                            tmp,
                            lambda count: progress(
                                f"机位 {n}/{len(urls)} · {count / 1048576:.1f} MB"
                            ),
                        )
                    elif kind == "字幕":
                        tmp.write_text(subtitles(key), "utf8")
                    else:
                        slides(key, tmp, progress)
                    if sessions.get("video") is not session:
                        raise ValueError("录屏账号已切换，请重新选择")
                    tmp.replace(dest)
                j.update(state="已保存", progress="")
            except Exception as exc:
                j.update(
                    state="失败",
                    progress=str(exc)
                    if type(exc) is ValueError
                    else "检查登录、网络或磁盘空间",
                )

            finally:
                with guard:
                    if s and video_owner == s.db:
                        profile_store.save_transfers(s.db, "recordings", jobs)

    threading.Thread(target=run, daemon=True).start()


def handle(s, d):
    site = d["site"]
    op = d["op"]
    if op == "login":
        sign_in(site)
    if op in ("login", "status"):
        return dict(
            status=states.get(site, "未连接"),
            repair=states.get(site) == REPAIR,
            space=sessions.get("pan", {}).get("spaceId") if site == "pan" else None,
        )
    if op == "logout":
        if states.get(site) in PENDING:
            raise ValueError("请先关闭登录窗口")
        clear_session(site)
        return dict(ok=True)
    if site == "pan" and op == "courseDirectory":
        return course_directory(s, d)
    if site == "pan" and op in ("move", "copy"):
        import campus_files

        return campus_files.organize(d)
    if op == "list":
        return dict(rows=listing(site, d.get("folder", "")))
    if site == "pan" and op in ("preview", "media", "capacity", "mkdir", "download"):
        import campus_files

        if op == "download" and "expectedSpace" in d:
            with checked_space(d["expectedSpace"]):
                return campus_files.handle(s, d)
        return campus_files.handle(s, d)
    if site == "video" and op == "transcript" and str(d["id"]).isdigit():
        return dict(rows=[[int(x["bg"]) / 1000, x["res"]] for x in transcript(str(d["id"]))])
    if site == "video" and op == "watch" and str(d["id"]).isdigit():
        import campus_files

        return dict(
            urls=[campus_files.ticket(site, url) for url in tracks(str(d["id"]))]
        )
    if op == "upload" and site == "pan" and d.get("confirm") is True:
        if "expectedSpace" in d:
            session = auth("pan")
            if (
                session["spaceId"] != d["expectedSpace"]
                or s.root.name != d.get("expectedProfile")
                or s.get(d["id"], "f")["rev"] != d.get("expectedRev")
            ):
                raise ValueError("资料或云盘账号已变更，请重新选择")
            token = _archive_session.set(session)
            try:
                copy = archive_copy if d.get("incremental") else upload
                return copy(s, archive_folder(s, d), d["id"])
            finally:
                _archive_session.reset(token)
        return upload(s, d["folder"], d["id"])
    if site == "video":
        if op == "clearJobs":
            with guard:
                rows = [j for j in video_jobs(s) if j["state"] != "已保存"]
                profile_store.save_transfers(s.db, "recordings", rows)
                if video_owner == s.db:
                    jobs[:] = [j for j in jobs if j["state"] != "已保存"]
                return dict(jobs=rows)
        if op == "jobs":
            return dict(jobs=video_jobs(s))
        if op == "batch":
            keys = set(d["ids"])
            types = [k for k in ("字幕", "课件", "录像") if k in d["types"]]
            if not types or not keys or not d.get("folder"):
                raise ValueError("请选择课次和下载内容")
            entries = [
                x
                for x in listing(site, d["folder"])
                if x["id"] in keys and x["id"].isdecimal()
            ]
            if len(entries) != len(keys):
                raise ValueError("课次列表已变化，请刷新")
            batch(s, entries, types, d["folder"])
            return dict(ok=True)
    raise ValueError("不支持的操作")
