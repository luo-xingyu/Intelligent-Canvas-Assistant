"""Student workspace: scoped references, calendar, file queue and local mirrors."""

from pathlib import Path
from datetime import timedelta
import json, os, re, subprocess, threading
from intelligence import now, ai, model
from guidance import evidence
from service import uid
from desktop import WSL, WIN, winpath
import requests

VERSION = "3.0.1"
guard = threading.RLock()
queues = {}


def safe(name):
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name).strip(" .")[:115]
    if not name or re.fullmatch(
        "CON|NUL|AUX|PRN|COM[0-9]|LPT[0-9]", name.split(".")[0], re.I
    ):
        return "_" + name
    return name


def root(s, cloud=False):
    path = s.s.get("storage", {}).get("cloud" if cloud else "local")
    if not path and cloud:
        raise ValueError("请先在设置中选择交大云盘客户端的同步目录")
    return Path(path or Path.home() / "Downloads" / "知课" / s.root.name).resolve()


def storage(s, d):
    if "local" in d:
        paths = {}
        for key in ("local", "cloud"):
            path = d.get(key, "").strip()
            if not path:
                continue
            if WSL and re.match(r"^[A-Za-z]:", path):
                path = subprocess.check_output(
                    ["wslpath", "-u", path], text=True
                ).strip()
            p = Path(path).expanduser()
            if not p.is_absolute() or not p.is_dir() or not os.access(p, os.W_OK):
                raise ValueError("请选用已有、可写的绝对目录")
            paths[key] = str(p.resolve())
        s.s.update(
            storage=paths,
            mirror=bool(d.get("mirror")),
            cloudMirror=bool(paths.get("cloud") and d.get("cloudMirror")),
        )
        s.save()
    return dict(
        **s.s.get("storage", {}),
        default=str(root(s)),
        mirror=s.s.get("mirror"),
        cloudMirror=s.s.get("cloudMirror"),
        version=VERSION,
    )


def delivered(s):
    file = s.root / "transfers.json"
    return json.loads(file.read_text("utf8")) if file.exists() else {}


def queue(s, d):
    with guard:
        jobs = queues.setdefault(str(s.root), [])
        if d.get("op") == "open":
            p = root(s, d.get("cloud"))
            p.mkdir(exist_ok=True, parents=True)
            if WIN:
                os.startfile(str(p))
            else:
                subprocess.Popen(
                    ["explorer.exe", winpath(p)] if WSL else ["xdg-open", str(p)]
                )
        elif d.get("op") in ("retry", "cancel", "pause", "resume"):
            for j in jobs:
                if j["key"] != d["key"]:
                    continue
                new = {
                    "retry": ("失败", "等待"),
                    "cancel": ("等待 暂停 传输中", "已取消"),
                    "pause": ("等待 传输中", "暂停"),
                    "resume": ("暂停", "等待"),
                }[d["op"]]
                if j["status"] in new[0].split():
                    j.update(status=new[1], error="")
        elif d.get("ids"):
            cloud = bool(d.get("cloud"))
            target = root(s, cloud)
            done = delivered(s)
            for i in dict.fromkeys(d["ids"]):
                f = s.get(i, "f")
                folder = [safe(f["course"])] + [
                    safe(t)
                    for t in (
                        f.get("folder") or f.get("module", "").split(" · ")[0]
                    ).split("/")
                    if t
                ]
                dest = target.joinpath(*folder, safe(f["name"]))
                if not dest.resolve().is_relative_to(target):
                    raise PermissionError("目录不可用")
                if any(
                    j["path"] == str(dest)
                    and j["rev"] == f["rev"]
                    and j["status"] in ("等待", "传输中", "暂停")
                    for j in jobs
                ):
                    continue
                prior = done.get(str(dest), {})
                if (
                    d.get("auto")
                    and prior.get("rev") == f["rev"]
                    and Path(prior["saved"]).is_file()
                ):
                    continue
                jobs.insert(
                    0,
                    dict(
                        key=uid(),
                        id=i,
                        rev=f["rev"],
                        name=f["name"],
                        cloud=cloud,
                        path=str(dest),
                        status="等待",
                        bytes=0,
                        total=f.get("size") or 0,
                    ),
                )
        if any(j["status"] == "等待" for j in jobs) and not any(
            j.get("busy") for j in jobs
        ):
            job = next(j for j in reversed(jobs) if j["status"] == "等待")
            job.update(busy=True, status="传输中", bytes=0)
            threading.Thread(target=transfer, args=(s, job), daemon=True).start()
        return [dict(j) for j in jobs[:500]]


def transfer(s, j):
    try:
        f = s.get(j["id"], "f")
        if f["rev"] != j["rev"]:
            raise ValueError()
        p = Path(j["path"])
        p.parent.mkdir(exist_ok=True, parents=True)
        if not p.resolve().is_relative_to(root(s, j["cloud"])):
            raise PermissionError()

        def checkpoint(count):
            with guard:
                if j["status"] != "传输中":
                    raise InterruptedError()
                j["bytes"] = count

        raw = s.file(j["id"], progress=checkpoint)
        checkpoint(0)
        j["total"] = len(raw)
        prior = delivered(s).get(str(p), {})
        known = Path(prior.get("saved", p))
        if (
            known.resolve().parent == p.parent
            and known.is_file()
            and known.read_bytes() == raw
        ):
            with guard:
                checkpoint(len(raw))
                j.update(status="已跳过", saved=str(known))
            return
        for n in range(1000):
            file = p if not n else p.with_name(f"{p.stem} ({n}){p.suffix}")
            try:
                out = file.open("xb")
            except FileExistsError:
                continue
            try:
                with out:
                    for k in range(0, len(raw), 1024 * 512):
                        checkpoint(k + out.write(raw[k : k + 1024 * 512]))
                with guard:
                    checkpoint(len(raw))
                    j.update(
                        status="已写入同步目录" if j["cloud"] else "已下载",
                        saved=str(file),
                    )
            except Exception:
                file.unlink(missing_ok=True)
                raise
            return
        raise ValueError()
    except Exception as exc:
        with guard:
            if j["status"] == "传输中":
                j.update(
                    status="失败",
                    error="检查目录、网络及文件权限 · " + type(exc).__name__,
                )
    finally:
        with guard:
            if j.get("saved"):
                records = delivered(s)
                records[j["path"]] = dict(rev=j["rev"], saved=j["saved"])
                try:
                    tmp = s.root / "transfers.tmp"
                    tmp.write_text(json.dumps(records), "utf8")
                    tmp.replace(s.root / "transfers.json")
                except OSError:
                    pass
            j["busy"] = False
            queue(s, {})


def mirror(s):
    for cloud, key in enumerate(("mirror", "cloudMirror")):
        if s.s.get(key):
            queue(
                s,
                dict(
                    auto=True,
                    cloud=cloud,
                    ids=[i for i, f in s.items.items() if f["kind"] == "f"],
                ),
            )


def calendar(s):
    if not s.client:
        return []
    today = now()
    events = []
    for cid in s.s.get("courseNames", {}):
        rows = s.client.optional(
            "calendar_events",
            **{
                "context_codes[]": "course_" + cid,
                "start_date": (today - timedelta(days=45)).date().isoformat(),
                "end_date": (today + timedelta(days=90)).date().isoformat(),
                "type": "event",
            },
        )
        for e in rows:
            if e.get("start_at"):
                events.append(
                    dict(
                        name=e["title"],
                        due=e["start_at"],
                        course=s.s["courseNames"][cid],
                        url=e.get("html_url"),
                    )
                )
    return events


def tutor(s, d, lock=guard):
    ids = list(dict.fromkeys(d["ids"]))[:12]
    sources = []
    files = []
    for i in ids:
        x = s.items.get(i)
        if not x:
            raise ValueError("资料已变化，请重新选择")
        if x["kind"] == "f":
            files.append(i)
        else:
            sources.append(
                dict(id=i, location=x["name"], text=x.get("body", "")[:1800])
            )
    q = d["q"][:3000]
    if files:
        with lock:
            s.index(files)
            sources.extend(evidence(s, files, q))
    if d.get("selection"):
        sources.append(
            dict(
                id=ids[0] if ids else "",
                location="选中文字或字幕",
                text=d["selection"][:4500],
            )
        )
    refs = [
        dict(**r, name=s.items.get(r["id"], {}).get("name", "选中文字"))
        for r in sources
    ]
    if d.get("provider") == "codex":
        from codex_bridge import answer as ask_cli

        if d.get("consent") is not True:
            raise ValueError("请确认将问题及所选材料发送给 Codex")
        if not q.strip():
            raise ValueError("请填写问题")
        if ids and not refs:
            raise ValueError("未找到可读正文，请更换引用材料")
        return dict(answer=ask_cli(q, refs, d["key"]), refs=refs)
    if not refs:
        raise ValueError("未找到可读正文，请选择有文本的材料或粘贴字幕")
    answer = "当前使用本地规则，以下为相关原文。"
    if ai():
        answer = model(
            '按问题回答，引用材料用[1]等序号，区分事实和建议；材料不足请指出。返回 {\\"answer\\":\\"Markdown 正文\\"}',
            [q, [[r["name"], r["location"], r["text"][:1400]] for r in refs]],
        )["answer"]
    return dict(answer=answer, refs=refs)


def releases():
    r = requests.get(
        "https://api.github.com/repos/luo-xingyu/Intelligent-Canvas-Assistant/releases/latest",
        timeout=10,
    )
    if r.status_code == 404:
        return dict(message="当前未找到公开发行版")
    r.raise_for_status()
    name = r.json()["tag_name"]
    if not re.fullmatch(r"v?\d+\.\d+\.\d+", name):
        return dict(message="没有可比较的稳定版本")
    newer = tuple(map(int, name.lstrip("v").split("."))) > tuple(
        map(int, VERSION.split("."))
    )
    return dict(
        message=("可更新至 " + name if newer else "未发现更高版本"), newer=newer
    )


def grade_groups(s, cid):
    if not s.client or cid not in s.s.get("courseNames", {}):
        raise ValueError("请先连接课程")
    course = s.client.call("courses/" + str(int(cid))).json()
    groups = s.client.optional("courses/" + str(int(cid)) + "/assignment_groups")
    return dict(
        weighted=bool(course.get("apply_assignment_group_weights")),
        groups=[
            dict(
                name=g["name"], weight=g.get("group_weight"), rules=g.get("rules") or {}
            )
            for g in groups
        ],
    )
