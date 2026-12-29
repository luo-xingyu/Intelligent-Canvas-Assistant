"""Declarative plans. Generated text is never run as code or as an API name."""

import re
from datetime import timedelta
from intelligence import now, date, ai, skill_model as model, search
from service import uid
from skills import route

TOOLS = {
    "同步": "无参数",
    "作业": "筛选语句",
    "要求": "上一步作业",
    "公告": "筛选语句",
    "评分": "筛选语句",
    "资料": "关键词或课程名",
    "待办": "单条公告，需确认",
    "合并": "资料，需确认",
    "下载": "资料，需确认",
    "摘要": "资料，需确认",
}
WRITES = {"待办": "todo", "合并": "merge", "下载": "download", "摘要": "summary"}
BUILTINS = {
    "每日学习简报": "同步\n作业 未来三天未交\n公告 最新\n评分 最新",
    "明日截止检查": "作业 明天未交\n要求",
    "本周反馈整理": "评分 本周\n公告 本周",
    "考试通知整理": "公告 考试",
    "课程速览": "作业 未来七天未交\n公告 最新\n评分 最新",
    "交前清单": "作业 未提交\n要求",
    "会议提醒": "公告 最新会议\n待办",
    "复习资料包": "资料 梯度下降\n合并",
}


def validate(plan):
    lines = [x.strip() for x in plan.strip().splitlines() if x.strip()]
    if not 1 <= len(lines) <= 12:
        raise ValueError("请填写 1 至 12 个步骤")
    previous = ""
    for i, line in enumerate(lines):
        tool, _, arg = line.partition(" ")
        if tool not in TOOLS or len(line) > 300:
            raise ValueError("未知工具或参数过长：" + tool)
        if tool in ("同步", "要求", *WRITES) and arg:
            raise ValueError(tool + " 不接受参数")
        required = {
            "要求": "作业",
            "待办": "公告",
            "合并": "资料",
            "下载": "资料",
            "摘要": "资料",
        }.get(tool)
        if required and previous != required:
            raise ValueError(tool + " 需要紧跟在" + required + "之后")
        if tool in WRITES and i != len(lines) - 1:
            raise ValueError("需确认的操作只能放在最后")
        previous = tool
    return lines


def generate(q):
    if ai():
        prompt = '把需求转换为学生助手的技能，返回 JSON，如 {"name":"三日清单","steps":[{"tool":"作业","filter":"未来三天未交"},{"tool":"要求"},{"tool":"公告","filter":"最新"}]}。tool 只能选：同步、作业、要求、公告、评分、资料、待办、合并、下载、摘要。仅作业、公告、评分、资料可以有 filter。要求紧跟作业；待办紧跟公告；合并、下载、摘要紧跟资料；写入只能在最后，禁止提交。保留用户指定名称。'
        for attempt in range(2):
            try:
                result = model(prompt, q)
                steps = result.get("steps")
                if steps is None:
                    steps = result["plan"].splitlines()
                lines = []
                for step in steps:
                    if isinstance(step, str):
                        tool, _, arg = step.strip().partition(" ")
                    else:
                        tool, arg = step["tool"], step.get("filter") or ""
                    if tool in ("同步", "要求", *WRITES):
                        arg = ""
                    lines.append((tool + " " + arg).strip())
                name = result.get("name") or "我的技能"
                return dict(name=name[:40], plan="\n".join(validate("\n".join(lines))))
            except (ValueError, TypeError, KeyError, AttributeError) as e:
                if attempt:
                    raise ValueError(
                        "未生成有效步骤，请换种描述或从操作列表选择"
                    ) from e
                prompt += " 上次输出的工具顺序或参数无效，请检查每步依赖后重写。"
    name = re.search(r"[「“《](.+?)[」”》]", q)
    steps = []
    for clause in re.split("然后|再|[，,；。]", q):
        if "同步" in clause:
            steps.append("同步")
        if "作业" in clause:
            steps.append("作业 " + clause)
        if "要求" in clause:
            steps.append("要求")
        if "公告" in clause:
            steps.append("公告 " + clause)
        if "评分" in clause:
            steps.append("评分 " + clause)
        if re.search("资料|课件|讲义", clause):
            steps.append(
                "资料 " + re.sub("合并|下载|摘要|生成技能|创建技能", "", clause)
            )
        steps.extend(k for k in WRITES if k in clause)
    return dict(
        name=name[1] if name else "我的组合技能",
        plan="\n".join(validate("\n".join(steps))),
    )


def registry(state):
    return {
        **{
            k: dict(plan=v, enabled=True, minutes=0, builtin=True)
            for k, v in BUILTINS.items()
        },
        **state.get("skills", {}),
    }


def manage(s, d):
    skills = s.s.setdefault("skills", {})
    name = d["name"].strip()
    if not name or len(name) > 40 or name in BUILTINS:
        raise ValueError("请使用新的技能名称（1–40 字）")
    if d.get("create") and name in skills:
        raise ValueError("技能名称已存在，请修改名称或编辑已有技能")
    if d.get("delete"):
        skills.pop(name, None)
    else:
        plan = "\n".join(validate(d["plan"]))
        minutes = d.get("minutes", 0)
        if minutes not in (0, 15, 60, 1440):
            raise ValueError("定时间隔无效")
        if minutes and any(l in WRITES for l in plan.splitlines()):
            raise ValueError("定时任务只能使用只读步骤")
        previous = skills.get(name, {})
        history = previous.get("history", [])
        if previous and previous["plan"] != plan:
            history = [dict(plan=previous["plan"], at=now().isoformat()), *history][:8]
        skills[name] = dict(
            history=history,
            plan=plan,
            enabled=d.get("enabled") is True,
            minutes=minutes,
            next=(now() + timedelta(minutes=minutes)).isoformat(),
        )
    s.save()


def enqueue(s, d):
    name = d["name"]
    if d.get("test"):
        lines = validate(d["plan"])
        if lines[-1] in WRITES:
            lines.pop()
    else:
        skill = registry(s.s)[name]
        if not skill["enabled"]:
            raise ValueError("技能已停用")
        lines = validate(skill["plan"])
    jobs = s.s.setdefault("jobs", {})
    for j in jobs.values():
        if (
            j["name"] == name
            and j["status"] in ("等待", "运行中", "待确认")
            and lines == j["lines"]
        ):
            return j
    job = dict(
        id=uid(),
        name=name,
        lines=lines,
        log=[],
        ids=[],
        status="等待",
        at=now().isoformat(),
    )
    jobs[job["id"]] = job
    for k in list(jobs):
        if len(jobs) > 80 and jobs[k]["status"] in ("完成", "已取消"):
            del jobs[k]
    s.save()
    return job


def schedule(s):
    for name, skill in s.s.get("skills", {}).items():
        if skill["enabled"] and skill["minutes"] and now() >= date(skill["next"]):
            skill["next"] = (now() + timedelta(minutes=skill["minutes"])).isoformat()
            enqueue(s, dict(name=name))


def advance(s, j):
    pos = len(j["log"])
    line = j["lines"][pos]
    tool, _, arg = line.partition(" ")
    ids = j["ids"]
    j.update(status="运行中", error="")
    s.save()
    try:
        if tool == "同步":
            s.sync()
            ids = []
            detail = "同步完成"
        elif tool == "要求":
            details = []
            for i in ids:
                x = s.analyze(s.get(i, "a"))
                details.append(x["name"] + "：" + "；".join(r[1] for r in x["rules"]))
            detail = "\n".join(details)
        elif tool in WRITES:
            if not ids:
                raise ValueError("没有匹配对象，请调整筛选条件")
            if tool == "待办":
                if len(ids) != 1:
                    raise ValueError("请限定到一条公告")
                x = s.analyze(s.get(ids[0], "n"))
                params = {k: x[k] for k in ("time", "place", "action")}
            else:
                params = dict(folder="复习资料", topic=j["lines"][pos - 1])
            j["token"] = s.prepare(WRITES[tool], ids, params)["token"]
            j["status"] = "待确认"
            detail = "请在任务中心核对"
        else:
            query = tool + " " + arg
            r = route(
                s,
                query,
                [],
                staged=True,
                forced={
                    "作业": "assignments",
                    "公告": "news",
                    "评分": "news",
                    "资料": "search",
                }[tool],
            )
            ids = r["ids"]
            if r.get("scope"):
                files = s.index(r["scope"])
                if any(f.get("error") for f in files):
                    raise ValueError("部分资料未解析，请重试或缩小范围")
                ids = list(
                    dict.fromkeys(
                        h[0] for h in search(files, arg or query, root=s.root)
                    )
                )
            detail = (
                "\n".join(
                    s.items[i]["course"]
                    + " · "
                    + s.items[i]["name"]
                    + " "
                    + (s.items[i].get("due") or s.items[i].get("body", ""))
                    for i in ids
                )
                or "无匹配项"
            )
        j["ids"] = ids
        j["log"].append(dict(step=line, text=detail[:6000], at=now().isoformat()))
        if j["status"] != "待确认":
            j["status"] = "完成" if len(j["log"]) == len(j["lines"]) else "等待"
    except Exception as exc:
        j.update(
            status="失败",
            error=str(exc) if isinstance(exc, ValueError) else type(exc).__name__,
        )
    s.save()


def settle(s, token, status):
    for j in s.s.get("jobs", {}).values():
        if j.get("token") == token and j["status"] == "待确认":
            j["status"] = status
            s.save()
