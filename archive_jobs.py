"""Account-bound cloud archive jobs. UI reads status; the desktop worker owns execution."""
from copy import copy
import json
import threading
import school
import profile_store

gate = threading.RLock()
active = set()


def key(parts):
    return json.dumps(parts, ensure_ascii=False, separators=(",", ":"))


def load(s):
    return profile_store.transfer_state(s.db, "archive-v5", dict(rules={}, jobs={}, done={}))


def save(s, data):
    profile_store.save_transfers(s.db, "archive-v5", data)


def enqueue(s, data, rule):
    count = 0
    for x in list(s.items.values()):
        if (x["kind"] != "f" or not x.get("rev") or
                ("download" in x and not x["download"]) or
                str(x.get("cid") or x["course"]) != rule["course"] or
                (not rule.get("allTypes") and (x.get("category") or "其他") not in rule["types"])):
            continue
        rev = x["id"] + ":" + x["rev"]
        record = "archive.done." + key([rule["space"],rule["folder"],rule.get("layout") or "flat"])
        if rev in rule.get("ignore", []) or data["done"].get(record, {}).get(x["id"]) == rev:
            continue
        ident = key([s.root.name,record,rev])
        if ident in data["jobs"]:
            continue
        data["jobs"][ident] = dict(key=ident, profile=s.root.name, record=record,
            policy=rule["policy"], space=rule["space"], folder=rule["folder"],
            layout=rule.get("layout"), id=x["id"], name=x["name"], rev=rev, status="等待")
        count += 1
    return count


def handle(s, d):
    if d.get("profile") != s.root.name:
        raise ValueError("账号已切换，请刷新")
    with gate:
        data = load(s)
        jobs = data["jobs"]
        op = d["op"]
        count = 0
        if op == "import":
            for j in d["jobs"]:
                if j["profile"] != s.root.name:
                    raise ValueError("归档账号不一致，旧队列仍保留")
                jobs.setdefault(j["key"], {**j, "status": "暂停"})
        elif op in ("configure", "enqueue"):
            r = d["rule"]
            if (d.get("confirm") is not True or r["policy"] != key([r["space"], r["course"]])
                    or not r["space"].startswith("pan.") or not isinstance(r["folder"],str)):
                raise ValueError("请重新确认课程目录")
            if op == "configure":
                if d.get("legacy") and r["policy"] in data["rules"]:
                    return dict(jobs=list(jobs.values()), done=data["done"], count=0)
                record = "archive.done." + key([r["space"],r["folder"],r.get("layout") or "flat"])
                for i, rev in d.get("saved", {}).items():
                    data["done"].setdefault(record, {}).setdefault(i,rev)
                data["rules"].pop(r["policy"], None)
                if r.get("mode") == "自动":
                    data["rules"][r["policy"]] = r
                for j in jobs.values():
                    if not d.get("legacy") and j["policy"] == r["policy"] and j["status"] not in ("上传中","已归档"):
                        j["status"] = "已取消"
            else:
                record = "archive.done." + key([r["space"], r["folder"], r.get("layout") or "flat"])
                if d.get("scan"):
                    data["done"].pop(record, None)
                else:
                    for i, rev in d.get("saved", {}).items():
                        data["done"].setdefault(record, {}).setdefault(i,rev)
                for k,j in list(jobs.items()):
                    if j["record"] == record and j["status"] in ("已取消","已归档"):
                        del jobs[k]
                count = enqueue(s, data, r)
        elif op == "clear":
            data["jobs"] = {k:j for k,j in jobs.items() if j["status"] not in ("已归档","已取消")}
        elif op in ("暂停","等待","已取消"):
            j = jobs[d["key"]]
            if j["status"] not in ("等待","暂停","失败","等待登录"):
                raise ValueError("任务状态已变化")
            if op == "已取消" and j["policy"] in data["rules"]:
                data["rules"][j["policy"]].setdefault("ignore", []).append(j["rev"])
            j.update(status=op, error="")
        elif op != "list":
            raise ValueError("未知归档操作")
        if op != "list":
            save(s, data)
        return dict(jobs=list(data["jobs"].values()), done=data["done"], count=count)


def advance(s, is_current):
    with gate:
        if s.root in active:
            return
        data = load(s)
        jobs = data["jobs"]
        changed = False
        for rule in data["rules"].values():
            if enqueue(s, data, rule):
                changed = True
        session = school.sessions.get("pan")
        selected = None
        for job in jobs.values():
            if job["status"] not in ("等待","等待登录","上传中"):
                continue
            if not session or job["space"] != "pan." + str(session["spaceId"]):
                changed |= job["status"] != "等待登录"
                job["status"] = "等待登录"
                continue
            selected = job
            break
        if selected:
            selected["status"] = "上传中"
            changed = True
        if changed:
            save(s, data)
        if selected:
            active.add(s.root)
            threading.Thread(target=execute, args=(s,selected,session,is_current), daemon=True).start()


def execute(s, job, session, is_current):
    status, error = "已归档", ""
    try:
        if not is_current() or school.sessions.get("pan") is not session:
            raise ValueError("账号已切换，请重新确认")
        snapshot = copy(s)
        item = s.get(job["id"], "f").copy()
        snapshot.items = {job["id"]: item}
        if job["rev"] != item["id"] + ":" + item["rev"]:
            raise ValueError("文件已更新，请重新归档")
        school.handle(snapshot, dict(site="pan", op="upload", confirm=True,
            incremental=True, expectedProfile=s.root.name, expectedSpace=session["spaceId"],
            expectedRev=item["rev"], id=item["id"], folder=job["folder"], layout=job["layout"]))
    except Exception as exc:
        status = "失败" if school.sessions.get("pan") is session else "等待登录"
        error = str(exc) if isinstance(exc, ValueError) else "归档失败，请检查网络后重试"
    finally:
        with gate:
            try:
                data = load(s)
                data["jobs"][job["key"]].update(status=status, error=error)
                if status == "已归档":
                    data["done"].setdefault(job["record"], {})[job["id"]] = job["rev"]
                save(s, data)
            finally:
                active.discard(s.root)
