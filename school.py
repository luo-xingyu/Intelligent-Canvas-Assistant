"""Dedicated interactive school sessions. Never read the user's existing browser profile."""

import os, shutil, sysconfig, threading, time
from pathlib import Path
from urllib.parse import urlsplit, quote
import requests
from student import safe, root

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


def login_error(error):
    detail = str(error)
    if "error while loading shared libraries" in detail or "missing dependencies" in detail:
        return "登录浏览器缺少系统依赖。请在项目目录运行 .venv/bin/python -m playwright install-deps chromium 后重试。"
    if "Missing X server" in detail or "XServer" in detail:
        return "无法显示登录窗口，请在图形桌面或启用 WSLg 后重试。"
    if "Executable doesn't exist" in detail:
        return "未找到登录浏览器，请安装 Chrome 或运行 python -m playwright install chromium。"
    if "net::ERR_" in detail:
        return "学校登录页加载失败，请检查网络连接后重试。"
    return "登录窗口已关闭或启动失败，请检查 Chrome / Edge 或 Chromium 后重试。"


def sign_in(site):
    if site not in LOGIN:
        raise ValueError("未知站点")
    with guard:
        if states.get(site) in PENDING:
            return
        sessions.pop(site, None)
        states[site] = OPENING
    threading.Thread(target=interactive, args=(site,), daemon=True).start()


def interactive(site):
    try:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as pw:
            exe = next(
                (
                    shutil.which(n)
                    for n in ["google-chrome", "chromium", "chromium-browser"]
                    if shutil.which(n)
                ),
                None,
            )
            if not exe and os.name != "nt":
                candidates = list(
                    (Path.home() / ".cache/ms-playwright").glob(
                        "chromium-*/chrome-linux*/chrome"
                    )
                )
                if candidates:
                    exe = str(max(candidates, key=lambda x: x.stat().st_mtime))
            if os.name == "nt":
                exe = next(
                    (
                        str(p)
                        for k in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")
                        for f in (
                            "Google/Chrome/Application/chrome.exe",
                            "Microsoft/Edge/Application/msedge.exe",
                        )
                        if (p := Path(os.getenv(k, ".")) / f).is_file()
                    ),
                    None,
                )
            browser = pw.chromium.launch(
                headless=False, executable_path=exe, chromium_sandbox=True,
                env=browser_env(), timeout=20000,
            )
            context = browser.new_context()
            found = []

            def observe(response):
                if not response.ok:
                    return
                u = urlsplit(response.url)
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
            browser.close()
            with guard:
                if found:
                    sessions[site] = found[-1]
                    states[site] = "已连接"
                else:
                    states[site] = "登录已取消或超时"
    except Exception as error:
        states[site] = login_error(error)


def auth(site):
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
    r = requests.request(
        method,
        cloud_url(kind, path),
        params=dict(params, access_token=auth("pan")["accessToken"]),
        timeout=40,
        allow_redirects=False,
        **kwargs,
    )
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
                result.append(
                    dict(
                        id=(folder + "/" if folder else "") + name,
                        name=name,
                        folder=entry["type"] in ("dir", "directory", "folder"),
                        size=entry.get("size"),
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


def subtitles(key):
    for original in ("false", "true"):
        rows = video_api("course/ai/translate/" + key, useOriginal=original).get(
            "beforeAssemblyList"
        )
        if rows:
            return "\n".join(
                f"{n}\n{stamp(x['bg'])} --> {stamp(x['ed'])}\n{x['res']}\n"
                for n, x in enumerate(rows, 1)
            )
    raise ValueError("学校未提供字幕")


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


def upload(s, folder, file_id):
    f = s.get(file_id, "f")
    name = safe(f["name"])
    path = (folder + "/" if folder else "") + name
    content = s.file(file_id)
    size = 4 * 1024 * 1024
    if not content:
        raise ValueError("空文件不能分片上传")
    nums = list(range(1, (len(content) + size - 1) // size + 1))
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
            data=content[(n - 1) * size : n * size],
            allow_redirects=False,
            timeout=90,
        )
        if not 200 <= r.status_code < 300:
            raise ValueError("云盘分片上传失败")
    cloud_request("POST", "file", ctx["confirmKey"], dict(params, confirm="null"))
    return {"ok": True}


jobs = []


def batch(s, entries, types):
    from downloads import fetch

    base = root(s) / "课程录屏"
    base.mkdir(parents=True, exist_ok=True)
    if not base.resolve().is_relative_to(root(s)):
        raise ValueError("目录无效")
    with guard:
        if any(j["state"] in ("排队中", "下载中") for j in jobs):
            raise ValueError("请等待当前批次完成")
        jobs[:] = [
            dict(id=e["id"], name=e["name"], kind=k, state="排队中", progress="")
            for e in entries
            for k in types
        ]

    def run():
        for j in jobs[:]:
            j["state"] = "下载中"
            key = j["id"]

            def progress(v):
                j.update(progress=v)

            try:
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
                    tmp.replace(dest)
                j.update(state="已保存", progress=str(base))
            except Exception as exc:
                j.update(
                    state="失败",
                    progress=str(exc)
                    if type(exc) is ValueError
                    else "检查登录、网络或磁盘空间",
                )

    threading.Thread(target=run, daemon=True).start()


def handle(s, d):
    site = d["site"]
    op = d["op"]
    if op == "login":
        sign_in(site)
    if op in ("login", "status"):
        return dict(status=states.get(site, "未连接"))
    if op == "logout":
        if states.get(site) in PENDING:
            raise ValueError("请先关闭登录窗口")
        sessions.pop(site, None)
        states.pop(site, None)
        return dict(ok=True)
    if op == "list":
        return dict(rows=listing(site, d.get("folder", "")))
    if op == "upload" and site == "pan" and d.get("confirm") is True:
        return upload(s, d["folder"], d["id"])
    if site == "video":
        if op == "jobs":
            return dict(jobs=jobs)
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
            batch(s, entries, types)
            return dict(ok=True)
    raise ValueError("不支持的操作")
