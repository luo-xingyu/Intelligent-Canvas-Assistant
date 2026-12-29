import profile_store
import retrieval
import threading
from weakref import WeakValueDictionary
import json, os, secrets, re, requests
from pathlib import Path
from datetime import timedelta
from dotenv import load_dotenv
from connections import model_label, model_settings
from documents import render, parse, bundle
from intelligence import now, date, ai, extract, study_model as model
from canvas import Canvas

from connections import load_vault

load_dotenv(Path.cwd() / ".env")
load_vault()


def uid():
    return secrets.token_hex(12)


def demo(start, updated):
    courses = ["人工智能导论", "机器学习", "人机交互技术"]
    for i, (title, days) in enumerate(
        zip(
            ["Survey 调研报告", "梯度下降实验", "交互原型设计", "模型评估练习"],
            [1, 2, 5, -2],
        )
    ):
        yield dict(
            kind="a",
            course=courses[i % 3],
            name=title,
            id="a" + str(i),
            due=(start + timedelta(days=days)).isoformat(),
            submitted=start.isoformat() if i == 3 else None,
            body="格式：pdf；命名：学号_姓名[.]pdf；篇幅：正文6页以内，参考文献另计；章节：研究背景；章节：方法比较"
            if not i
            else "格式：pdf；章节：实验结果",
            attachments=["f4"] if not i else [],
            url="",
        )
    yield dict(
        kind="n",
        id="n0",
        course=courses[2],
        name="课程项目展示会",
        posted=start.isoformat(),
        body=(start + timedelta(days=3)).strftime("%Y-%m-%d 15:00")
        + "｜"
        + ("线上会议室" if updated else "东中院 203")
        + "｜携带演示文件",
        url="",
    )
    yield dict(
        kind="g",
        id="g0",
        course=courses[0],
        name="模型评估练习",
        body="95 · 补充实验已计入" if updated else "88 · 请补充实验",
        url="",
    )
    for i, t in enumerate(
        [
            "梯度下降沿负梯度方向逐步更新参数。",
            "过拟合：训练集表现好，测试集误差大。",
            "权重衰减是加入范数惩罚的正则化方法。",
            "用户访谈与可用性测试。",
            "章节：实验结果",
        ]
    ):
        yield dict(
            kind="f",
            course=courses[[1, 1, 1, 2, 0][i]],
            id="f" + str(i),
            name=[
                "优化基础.pdf",
                "课堂讲义.pdf",
                "课堂讲义.pdf",
                "用户研究.pdf",
                "提交说明.txt",
            ][i],
            week=i + 1,
            category=["课件", "讲义", "讲义", "课件", "作业附件"][i],
            text=t,
            url="",
        )


_cache_guard = threading.Lock()
_cache_locks = WeakValueDictionary()


class Service:
    def __init__(self, path=None, client=None):
        self.client = client or (Canvas() if os.getenv("MODE") == "live" else None)
        profile = self.client.call("users/self/profile").json() if self.client and path is None else {}
        self.account_name = str(profile.get("name") or profile.get("id") or "")
        self.root = Path(
            path
            or (
                "data/live-"
                + re.sub(r"[^A-Za-z0-9.-]", "_", self.client.base)
                + "-"
                + str(profile["id"])
                if self.client
                else "data/demo"
            )
        )
        self.root.mkdir(parents=True, exist_ok=True)
        self.db = self.root / "zhike.db"
        self.s = profile_store.load(self.db,
            dict(
                start=now().isoformat(),
                items={},
                news=[],
                todos={},
                pending={},
                updated=False,
            )
        )
        self.items = self.s["items"]
        self.sync_guard = threading.Lock()
        self.refresh_needed = False

    def save(self):
        profile_store.write(self.db, self.s)

    def remember_file(self, old):
        if not old.get("rev"):
            return
        versions = self.s.setdefault("fileHistory", {}).setdefault(old["id"], [])
        versions.insert(0, {k: old.get(k) for k in ("rev", "name", "size", "modified")})
        del versions[5:]

    def compare_file(self, d):
        from difflib import unified_diff
        f = self.get(d["id"], "f")
        versions = self.s.get("fileHistory", {}).get(f["id"], [])
        entry = next((x for x in versions if x["rev"] == d.get("rev")), None)
        if not entry:
            return {"versions": versions}
        path = self.root / entry["rev"]
        if not path.is_file() or path.is_symlink():
            raise ValueError("旧版未缓存，只能查看修改时间和大小")
        def lines(name, raw):
            return [line for _, text in parse(name, raw) for line in text.splitlines()][:5000]
        before = lines(entry["name"], path.read_bytes())
        after = lines(f["name"], self.file(f["id"]))
        changes = unified_diff(before, after, "旧版", "当前版", lineterm="")
        return {"diff": "\n".join(changes)[:20000] or "可提取的正文没有差异"}

    def sync(self, update=False, verify=False):
        if update and not self.client:
            self.s["updated"] = True
        rows = list(
            self.client.resources()
            if self.client
            else demo(date(self.s["start"]), self.s["updated"])
        )
        self.apply_resources(rows, self.client, verify)

    def apply_resources(self, rows, source, verify=False):
        self.s["terms"] = getattr(source, "course_terms", {})
        self.s["courseNames"] = getattr(
            source,
            "course_names",
            {str(x["cid"]): x["course"] for x in rows if x.get("cid")},
        )
        active = {x["id"] for x in rows}
        attached = {fid for x in rows for fid in x.get("attachments", [])}
        for id in list(self.items):
            if id not in active:
                del self.items[id]
        for x in sorted(rows, key=lambda x: x["kind"] != "f"):
            id = x["id"]
            old = self.items.get(id, {})
            if id in attached:
                x["category"] = "作业附件"
            if x["kind"] == "f" and os.getenv("OCR_IMAGES") == "true":
                x["ocr_images"] = True
            if x["kind"] == "f":
                x.update(self.s.get("labels", {}).get(id, {}))
            if x["kind"] in ("a", "n"):
                x["extractor"] = self.extractor()
            if x["kind"] == "a":
                x["refs"] = [self.items.get(k, {}).get("rev") for k in x["attachments"]]
                if not self.client and old:
                    x["submitted"] = old["submitted"]
            signature = {k: v for k, v in x.items() if k not in ("download", "rich")}
            if "rich" in x and old:
                old["rich"] = x["rich"]
            if (
                verify
                and self.client
                and x["kind"] == "f"
                and old
                and (self.root / old["rev"]).exists()
            ):
                try:
                    content = self.client.download(x)
                except (requests.RequestException, ValueError, OSError):
                    old["verification"] = "核验失败，请重试"
                    continue
                old.pop("verification", None)
                if content != (self.root / old["rev"]).read_bytes():
                    x.update(
                        signature=signature,
                        rev=uid(),
                        indexed=False,
                        verification="正文已变更",
                    )
                    (self.root / x["rev"]).write_bytes(content)
                    self.remember_file(old)
                    self.s.setdefault("courseUpdates", []).insert(0, dict(id=id, name=x["name"], at=now().isoformat(), summary="文件正文已更新"))
                    self.items[id] = x
                    continue
            if (
                old.get("signature") == signature
                and not old.get("error")
                and (
                    self.client or x["kind"] != "f" or (self.root / old["rev"]).exists()
                )
            ):
                if "download" in x:
                    old["download"] = x["download"]
                continue
            if (
                x["kind"] == "f"
                and old
                and old.get("ocr_images") == x.get("ocr_images")
                and all(
                    old.get("signature", {}).get(k) == v
                    for k, v in signature.items()
                    if k not in ("module", "week", "category")
                )
            ):
                old.update(x, signature=signature)
                continue
            if x["kind"] == "f" and old:
                self.remember_file(old)
            x.update(signature=signature, rev=uid())
            if x["kind"] == "f":
                if not self.client:
                    raw = (
                        render(x["text"])
                        if x["name"].endswith("pdf")
                        else x["text"].encode()
                    )
                    (self.root / x["rev"]).write_bytes(raw)
                    x["parts"] = parse(x["name"], raw)
                else:
                    x["indexed"] = False
            if x["kind"] in ("a", "n"):
                x["pending"] = True
                if (
                    old.get("edited")
                    and x["body"] == old["body"]
                    and x.get("refs") == old.get("refs")
                ):
                    x.update(rules=old["rules"], edited=True, pending=False)
                elif not self.client:
                    self.analyze(x)
            if x["kind"] == "n" and old and not old.get("posted") and x.get("posted"):
                for event in self.s["news"]:
                    if event["id"] == id and not event["before"]:
                        event["at"] = x["posted"]
            if x["kind"] in ("n", "g") and any(
                old.get(k) != x.get(k) for k in ("body", "version", "name", "posted")
            ):
                changes = {}
                if old:
                    for key, label in [
                        ("name", "标题"),
                        ("body", "正文"),
                        ("posted", "发布时间"),
                        ("feedback", "反馈"),
                    ]:
                        if old.get(key) != x.get(key):
                            changes[label] = [old.get(key), x.get(key)]
                    if x["kind"] == "n":
                        old_fields = old["body"].split("｜")
                        new_fields = x["body"].split("｜")
                        if len(old_fields) == len(new_fields) == 3:
                            changes.pop("正文", None)
                            changes.update(
                                {
                                    k: [a, b]
                                    for k, a, b in zip(
                                        ["时间", "地点", "行动"], old_fields, new_fields
                                    )
                                    if a != b
                                }
                            )
                self.s["news"].insert(
                    0,
                    dict(
                        id=id,
                        at=x.get("version")
                        or (x.get("posted") if not old else None)
                        or now().isoformat(),
                        before=old.get("body", ""),
                        changes=changes,
                        previousFields={
                            k: old[k] for k in ("time", "place", "action") if k in old
                        }
                        if x["kind"] == "n"
                        else {},
                        body=x["body"],
                    ),
                )
            if x["kind"] in ("f", "a") and self.s.get("synced"):
                if not old:
                    summary = "新增资料" if x["kind"] == "f" else "新作业"
                elif x["kind"] == "f":
                    summary = "资料已更新" if old.get("version") != x.get("version") or old.get("size") != x.get("size") else ""
                else:
                    changed = []
                    if old.get("due") != x.get("due"):
                        def stamp(t):
                            return date(t).astimezone(now().tzinfo).strftime("%m-%d %H:%M") if t else "未设置"
                        changed.append(f"截止时间 {stamp(old.get('due'))} → {stamp(x.get('due'))}")
                    for key, label in [("body","说明"),("extensions","格式"),("rubric","评分标准"),("attachments","附件")]:
                        if old.get(key, []) != x.get(key, []):
                            changed.append(label + "已调整")
                    summary = " · ".join(changed)
                if summary:
                    self.s.setdefault("courseUpdates", []).insert(0, dict(
                        id=id, at=now().isoformat(), summary=summary, name=x["name"],
                        before=old.get("body","")[:5000] if old.get("body") != x.get("body") else ""))
                    del self.s["courseUpdates"][100:]
            self.items[id] = x
        self.s["news"].sort(key=lambda n: date(n["at"]), reverse=True)
        self.s["synced"] = now().isoformat()
        self.refresh_needed = False
        if self.s.get("mirror") or self.s.get("cloudMirror"):
            from student import mirror

            mirror(self)
        if self.s.get("offlineCourses"):
            from local_data import offline_courses
            offline_courses(self, dict(op="sync", profile=self.root.name))
        self.save()

    @staticmethod
    def extractor():
        from connections import task_routes
        route = task_routes()["extract"]
        if route and ai():
            return "extract:" + route
        config = model_settings()
        return ":".join((config["AI_PROVIDER"], config["MODEL"], os.getenv("AI_ACTIVE_PROFILE", ""))) if ai() else "local"

    def analyze(self, x):
        extractor = self.extractor()
        if not x.get("pending") and (x.get("edited") or x.get("extractor") == extractor):
            return x
        if x["kind"] == "a":
            self.index([k for k in x["attachments"] if k in self.items])
            x["missing"] = [
                k for k in x["attachments"] if not self.items.get(k, {}).get("parts")
            ]
        result = extract(x, self.items)
        if x["kind"] == "a":
            rules = result.get("rules")
            if not isinstance(rules, list) or not all(
                isinstance(row, list)
                and len(row) == 3
                and all(isinstance(t, str) for t in row)
                for row in rules
            ):
                raise ValueError("模型清单格式异常，请重新提取")
            if x.get("extensions"):
                rules.insert(0, ["格式", ",".join(x["extensions"]), "Canvas 格式限制"])
            x.update(rules=rules, deadline=result.get("deadline") or "")
        else:
            x.update({k: result.get(k) or "" for k in ("time", "place", "action")})
            event = next(
                (
                    n
                    for n in self.s["news"]
                    if n["id"] == x["id"] and n["body"] == x["body"]
                ),
                None,
            )
            if event and event.get("previousFields"):
                for field, label in [
                    ("time", "时间"),
                    ("place", "地点"),
                    ("action", "行动"),
                ]:
                    before = event["previousFields"].get(field)
                    if before is not None and before != x[field]:
                        event.setdefault("changes", {})[label] = [before, x[field]]
        x["pending"] = False
        x["extractor"] = extractor
        return x

    def index(self, ids):
        files = [self.get(i, "f") for i in ids]
        if self.parse_files(files):
            self.save()
        return files

    def parse_files(self, files):
        changed = False
        for f in files:
            if "parts" in f:
                continue
            changed = True
            try:
                if Path(f["name"]).suffix.lower() not in {
                    ".pdf",
                    ".pptx",
                    ".docx",
                    ".txt",
                    ".md",
                    ".csv",
                    ".png",
                    ".jpg",
                    ".jpeg",
                }:
                    f["error"] = "仅支持下载原件"
                    continue
                path = self.cached_path(f["id"])
                if path != self.root / f["rev"]:
                    raise ValueError("文件版本已更改")
                if Path(f["name"]).suffix.lower() in {".txt", ".md", ".csv"}:
                    parts = parse(f["name"], path.read_bytes())
                else:
                    from document_worker import parse_path
                    parts = parse_path(path, f["name"], getattr(self, "background_task", None))
                    if parts is None:
                        return False
                f["parts"] = parts
                f.pop("error", None)
                f["indexed"] = True
            except Exception as exc:
                f["error"] = "读取或解析失败：" + type(exc).__name__
        return changed

    def public(self):
        return dict(
            items={
                k: {
                    a: b
                    for a, b in v.items()
                    if a not in ("signature", "download", "parts")
                }
                | (
                    {"unavailable": "download" in v and not v.get("download"), "cached": (self.root / v["rev"]).is_file()}
                    if v["kind"] == "f" and v.get("rev")
                    else {}
                )
                for k, v in self.items.items()
            },
            offlineCourses=self.s.get("offlineCourses", {}),
            terms=self.s.get("terms", {}),
            courses=self.s.get("courseNames", {}),
            courseUpdates=[n for n in self.s.get("courseUpdates", []) if n["id"] in self.items],
            draftHistory=self.s.get("draftHistory", {}),
            news=[n for n in self.s["news"] if n["id"] in self.items],
            todos=self.s["todos"],
            synced=self.s.get("synced"),
            refreshNeeded=self.refresh_needed,
            desktop=self.s.get("desktop"),
            profile=self.root.name,
            accountName=self.account_name,
            rag=retrieval.enabled("embedding"),
            offline=getattr(self,"offline",False),
            live=bool(self.client),
            canSubmit=not getattr(self,"offline",False) and (not self.client or os.getenv("ALLOW_SUBMIT") == "true"),
            model=model_label(),
        )

    def get(self, id, kind):
        x = self.items.get(id)
        if not x or x["kind"] != kind:
            raise PermissionError("无权访问该资源")
        return x

    def file(self, id, progress=None):
        return self.cached_path(id, progress).read_bytes()

    def cached_path(self, id, progress=None):
        f = self.get(id, "f")
        path = self.root / f["rev"]
        if path.exists():
            return path
        with _cache_guard:
            gate = _cache_locks.setdefault(path.resolve(), threading.Lock())
        with gate:
            if self.get(id, "f")["rev"] != f["rev"]:
                raise ValueError("资料已更新，请刷新后重试")
            return self._populate_cache(f, path, progress)

    def _populate_cache(self, f, path, progress):
        if not path.exists() and getattr(self,"offline",False):
            raise ValueError("这份资料未缓存，请联网后打开")
        if not path.exists() and self.client:
            if progress and hasattr(self.client, "resume"):
                part = path.with_name(path.name + ".part")
                self.client.resume(f, part, progress)
                part.replace(path)
                return path
            raw = self.client.download(f)
            tmp = path.with_suffix("." + uid() + ".tmp")
            tmp.write_bytes(raw)
            tmp.replace(path)
        return path

    def prepare(self, op, ids, params):
        if op == "rules" and not params.get("rules"):
            raise ValueError("请至少保留一条要求")
        if not ids:
            raise ValueError("请先选择对象")
        kind = {
            "todo": "n",
            "delete": "n",
            "submit": "a",
            "rules": "a",
            "merge": "f",
            "download": "f",
            "summary": "f",
            "label": "f",
        }[op]
        targets = [self.get(i, kind) for i in ids]
        a = targets[0]
        if kind != "f" and len(ids) != 1:
            raise ValueError("请选择一项")
        if op == "todo" and not all(
            params.get(k, "").strip() for k in ["time", "place", "action"]
        ):
            raise ValueError("请补齐时间、地点和行动要求")
        if op == "todo":
            params = dict(params)
            from desktop import todo_time

            stamp = todo_time(params["time"])
            if stamp:
                params["at"] = stamp.isoformat()
            if params.get("syncCanvas") and (not self.client or not stamp):
                raise ValueError("同步到 Canvas 需要真实账号和完整日期时间")
        if op == "submit":
            draft = self.s.get("draft", {})
            if (
                draft.get("id") != a["id"]
                or draft.get("version") != params.get("version")
                or draft.get("rev") != a["rev"]
            ):
                raise ValueError("请重新自查文件")
            params = draft
        if op == "label":
            if (
                "week" in params
                and (type(params["week"]) is not int or not 0 <= params["week"] <= 60)
            ) or params.get("category") not in (
                "课件",
                "讲义",
                "作业附件",
                "实验资料",
                "阅读材料",
                "试题",
                "视频",
                "其他",
            ):
                raise ValueError("请指定有效的周次和资料类型")
            params = {k: params[k] for k in ("week", "category") if k in params}
        elif kind == "f" and (
            not re.fullmatch(r"[\w .-]{1,60}", params["folder"])
            or params["folder"].strip() in ("", ".", "..")
        ):
            raise ValueError("请填写有效目录名")
        token = uid()
        p = dict(
            op=op,
            ids=ids,
            params=params,
            revs=[x["rev"] for x in targets],
            objects=[x["course"] + " · " + x["name"] for x in targets],
            previous=self.s["todos"].get(ids[0]),
            labels=[[x["week"], x["category"]] for x in targets]
            if kind == "f"
            else None,
        )
        if op in ("submit", "todo", "delete", "rules", "label"):
            for key, entry in self.s["pending"].items():
                if entry == p:
                    return dict(token=key, preview=p)
        self.s["pending"][token] = json.loads(json.dumps(p))
        self.save()
        return dict(token=token, preview=p)

    def confirm(self, token, preview):
        p = self.s["pending"].get(token)
        if not p:
            raise PermissionError("确认已失效")
        if "result" in p:
            if preview != {k: v for k, v in p.items() if k != "result"}:
                raise ValueError("参数已改变，请重新确认")
            return p["result"]
        if preview != p:
            raise ValueError("参数已改变，请重新确认")
        op = p["op"]
        ids = p["ids"]
        a = self.items[ids[0]]
        v = p["params"]
        todos = self.s["todos"]
        if [self.items[i]["rev"] for i in ids] != p["revs"] or todos.get(ids[0]) != p[
            "previous"
        ]:
            raise ValueError("记录已更新，请重新确认")
        if p.get("labels") and p["labels"] != [
            [self.items[i]["week"], self.items[i]["category"]] for i in ids
        ]:
            raise ValueError("分类已更新，请重新确认")
        if op == "label":
            for i in ids:
                self.s.setdefault("labels", {}).setdefault(i, {}).update(v)
                self.items[i].update(v)
            result = {"状态": f"已更新 {len(ids)} 份资料的本地分类"}
        elif op == "todo":
            remote = (p["previous"] or {}).get("remote")
            if v.get("syncCanvas"):
                if not self.client:
                    raise ValueError("请先连接 Canvas")
                attempts = self.s.setdefault("plannerAttempts", {})
                if not remote:
                    if a["id"] in attempts:
                        raise ValueError(
                            "上次同步结果不明，请先在 Canvas 核对，避免重复创建"
                        )
                    attempts[a["id"]] = token
                    self.save()
                try:
                    remote = self.client.planner(a, v, remote)
                except requests.HTTPError as exc:
                    if (
                        exc.response is not None
                        and 400 <= exc.response.status_code < 500
                    ):
                        attempts.pop(a["id"], None)
                        self.save()
                    raise
                attempts.pop(a["id"], None)
            todos[a["id"]] = dict(
                at=v.get("at"),
                remote=remote,
                syncedCanvas=bool(v.get("syncCanvas")),
                time=v["time"],
                place=v["place"],
                action=v["action"],
                id=(p["previous"] or {}).get("id", uid()),
                source=a["id"],
                url=a["url"],
                name=a["name"],
            )
            result = todos[a["id"]]
        elif op == "delete":
            if v.get("syncCanvas") and todos[a["id"]].get("remote"):
                self.client.planner(a, {}, todos[a["id"]]["remote"], delete=True)
            todos.pop(a["id"])
            result = {"状态": "已删除"}
        elif op == "rules":
            if not all(
                len(row) == 3 and all(isinstance(t, str) for t in row)
                for row in v["rules"]
            ):
                raise ValueError("清单格式错误")
            a.update(rules=v["rules"], edited=True, rev=uid(), pending=False)
            result = {"状态": "清单已保存"}
        elif op == "submit":
            if v != self.s.get("draft"):
                raise ValueError("文件版本已变，请重新确认")
            if self.client:
                if (
                    os.getenv("ALLOW_SUBMIT") != "true"
                    or "online_upload" not in a["types"]
                ):
                    raise PermissionError("未启用真实提交或作业不接受文件")
                current = self.client.submission(a)
                if current.get("submitted_at") != a["submitted"]:
                    raise ValueError("平台记录已变化，请同步核对后重新确认")
                # A new preview or re-check of identical bytes must not bypass an ambiguous upload.
                for attempt in self.s.get("uploads", []):
                    if (
                        attempt["id"] == a["id"]
                        and attempt["submitted"] == a["submitted"]
                        and (self.root / attempt["version"]).read_bytes()
                        == (self.root / v["version"]).read_bytes()
                    ):
                        raise ValueError("上次提交结果不明，请先到 Canvas 核对")
                if token in self.s.get("attempts", []):
                    raise ValueError("上次提交结果不明，请核对平台后重新准备")
                self.s.setdefault("uploads", []).append(
                    dict(id=a["id"], submitted=a["submitted"], version=v["version"])
                )
                self.s.setdefault("attempts", []).append(token)
                self.save()
                receipt = self.client.submit(
                    a, v["name"], (self.root / v["version"]).read_bytes()
                )
                if not receipt.get("submitted_at"):
                    raise ValueError("平台未返回提交时间，请核对记录")
            else:
                receipt = dict(
                    id=uid(),
                    submitted_at=now().isoformat(),
                    workflow_state="模拟已提交",
                )
            result = {
                k: receipt.get(k) for k in ["id", "submitted_at", "workflow_state"]
            }
            a.update(submitted=result["submitted_at"], rev=uid())
        else:
            items = []
            notes = []
            if op in ("merge", "summary"):
                self.index(ids)
            for i in ids:
                f = self.get(i, "f")
                try:
                    raw = self.file(i)
                except (OSError, requests.RequestException, ValueError):
                    raw = None
                items.append((f, raw))
                if op == "summary" and not f.get("parts"):
                    items[-1] = (f, None)
                if op == "summary" and f.get("parts"):
                    try:
                        t = (
                            model(
                                '依据材料和主题返回 {"summary":"简明摘要，标注位置"}',
                                [v.get("topic"), f["parts"]],
                            )["summary"]
                            if ai()
                            else "\n".join(l + " " + t[:160] for l, t in f["parts"][:4])
                        )
                    except (requests.RequestException, ValueError, KeyError, TypeError):
                        items[-1] = (f, None)
                        continue
                    notes.append(
                        "## "
                        + f["name"]
                        + (" W" + str(f["week"]) if f["week"] else "")
                        + " "
                        + f["url"]
                        + "\n"
                        + t
                    )
            if op == "summary" and ai() and len(notes) > 1:
                try:
                    notes.insert(
                        0,
                        model(
                            '综合各文件返回 {"summary":"跨文件主题总结，注明来源"}',
                            notes,
                        )["summary"],
                    )
                except (requests.RequestException, ValueError, KeyError, TypeError):
                    notes.insert(0, "跨文件总结失败，以下保留各文件摘要。")
            data, ok, errors = bundle(items, v["folder"], op, "\n\n".join(notes))
            (self.root / (token + ".zip")).write_bytes(data)
            result = {
                "成功": ok,
                "失败": errors,
                "zip": token,
                "failedIds": [ids[int(title.split()[0]) - 1] for title in errors],
            }
        p["result"] = result
        self.save()
        return result
