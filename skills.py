from filters import window, relevant, number
from intelligence import ai, model, now, date, search
import re


TOOL_GUIDE = (
    "可用课程工具：assignments 查询作业与要求；news 查询公告和评分；"
    "search 查找课件并可基于原文问答；check 检查作业草稿；"
    "todo 从公告准备待办；delete 准备删除待办；submit 准备提交作业；"
    "download、merge、summary 分别准备下载、合并和整理资料；clock 读取当前北京时间。"
    "应用负责实际调用，写操作须让用户确认。"
)


def clock_reply(context):
    return dict(op="reply", ids=context, message=f"现在是{now():%H:%M}（北京时间，UTC+8）。")


def route(s, q, context, *, staged=False, forced=None):
    rows = list(s.items.values())
    op = ""
    days = 0
    index = 0
    course = ""
    term = q
    intent = {}
    context = [i for i in context if i in s.items]
    needs_rules = bool(
        re.search("要求|交什么|交哪些|提交什么|交哪些东西|要交啥|需要提交|交付物", q)
    )
    pending = bool(
        re.search(
            "未交|未提交|没交|未完成|没完成|没有完成|没提交|没有提交|还要交|待交|待提交",
            q,
        )
    )
    answer = bool(
        re.search(
            "解释|对比|比较|区别|为什么|原理|怎么理解|什么是|讲解|总结|概括|关系|说明一下|举例|根据.*回答",
            q,
        )
    )
    ordinal = re.search(r"第([一二三四五六七八九]|[0-9]+)(?!周)", q)
    if ordinal:
        n = ordinal[1]
        index = int(n) if n.isdigit() else "一二三四五六七八九".index(n) + 1
    if (
        context
        and all(i.startswith("a") for i in context)
        and (index or re.search("它|这个|这份|该作业|这项", q))
        and not re.search("检查|自查|帮我提交|确认提交", q)
        and (needs_rules or re.search("截止|交了吗|什么时候交|什么时候到期", q))
    ):
        selected = context[index - 1 : index] if index else context
        if not selected:
            return dict(
                op="ask", ids=context, message="序号不在上次列表中，请重新指定。"
            )
        return dict(
            op="assignments",
            ids=selected,
            steps=["requirements"] if needs_rules else [],
        )
    if (
        answer
        and context
        and all(i.startswith("f") for i in context)
        and re.search("这些|上述|它们|刚才|继续|再|其中|这份", q)
    ):
        return dict(op="answer", ids=context, steps=["answer"])
    if (
        needs_rules
        and context
        and all(i.startswith("a") for i in context)
        and re.search("这几|它们|其中|分别|上面|上述", q)
        and not pending
    ):
        return dict(op="assignments", ids=context, steps=["requirements"])

    if not forced and re.fullmatch(
        r"(?:请问[，, ]*)?(?:现在|当前|此刻)(?:是|的时间是)?(?:几点(?:钟)?(?:了)?|什么时间|时间是多少)[？?。！! ]*",
        q.strip(),
    ):
        return clock_reply(context)
    if (
        not forced
        and ai()
        and not pending
        and not (needs_rules and "作业" in q)
        and not re.search(
            "未提交|没交|第[一二三四五六七八九0-9]|查看最新公告|加入待办|提交这份作业|近期布置|哪些材料|哪些课件|哪些作业|作业列表|最新公告|查公告|作业截止|最近的作业",
            q,
        )
    ):
        intent = model(
            '你是Canvas助手。识别意图，决定直接回答还是使用工具。'
            '打招呼、询问能力、通用知识等不需要课程数据的问题，返回 op="reply"，并在 message 中自然回答。'
            '只在用户明确请求课程查询或操作时选择工具。缺少必要信息时用 op="ask"，message 只询问缺少的信息。'
            '不要声称已经完成查询或操作。'
            + TOOL_GUIDE
            + '作业说明加requirements，基于课件回答加answer，搜索后需整理时加merge、summary或download。'
            'course仅在明确给出课程名时填写；index为上次结果序号，从1起。'
            '输出 {"op":"reply|ask|clock|assignments|news|todo|delete|check|submit|search|download|merge|summary","message":"","days":0,"index":0,"course":"","term":"","steps":[],"unsubmitted":false}。',
            [q, [s.items[i]["name"] for i in context if i in s.items]],
        )
        if not isinstance(intent, dict):
            intent = {}
        op = intent.get("op") or intent.get("intent") or "ask"
        if not isinstance(op, str):
            op = "ask"
        if op == "clock":
            return clock_reply(context)
        if op in ("reply", "ask"):
            message = intent.get("message")
            if isinstance(message, str) and message.strip():
                return dict(op=op, ids=context, message=message.strip())
        days = int(intent.get("days") or 0)
        index = int(intent.get("index") or 0)
        course = intent.get("course") or ""
        term = intent.get("term") or q
        if not isinstance(term, str):
            term = q
        if not isinstance(course, str):
            course = ""
        pending = pending or intent.get("unsubmitted") is True
    else:
        for pattern, key in [
            ("删除", "delete"),
            ("待办", "todo"),
            ("自查|检查", "check"),
            ("下载", "download"),
            ("合并", "merge"),
            ("摘要", "summary"),
            ("公告|通知|评分", "news"),
            ("未提交|没交|作业列表|截止|哪些作业", "assignments"),
            (
                "作业.*要求|需要提交|未完成|没有完成|没完成|没提交|待交|未交|要交什么",
                "assignments",
            ),
            ("提交(?!格式|要求)", "submit"),
            ("课件|资料|查找|讲义|材料|试题|视频|附件|找", "search"),
            ("作业|任务", "assignments"),
        ]:
            if re.search(pattern, q):
                op = key
                break
        days = 3 if "三天" in q else 0
        horizon = re.search(r"(\d+)天", q)
        if horizon:
            days = int(horizon[1])
        m = re.search("第([一二三四五六七八九]|[0-9]+)", q)
        if m:
            index = (
                int(m[1]) if m[1].isdigit() else "一二三四五六七八九".index(m[1]) + 1
            )
        course = next((r["course"] for r in rows if r["course"] in q), "")
    steps = intent.get("steps", [])
    if not isinstance(steps, list):
        steps = []
    if pending and not re.search("检查|自查|提交这", q):
        op = "assignments"
    if needs_rules and "作业" in q and op not in ("check", "search", "submit"):
        op = "assignments"
    if op in ("ask", "", "answer") and answer:
        op = "search"
    if (
        answer
        and (not ai() or op == "summary")
        and not re.search("生成.*摘要|导出|下载|合并", q)
    ):
        op = "search"
    if op in ("merge", "summary", "download") and re.search(
        "找到|找出|搜索|查找|检索", q
    ):
        steps = [*steps, op]
        op = "search"
    if forced:
        op = forced
    course = max(
        (x["course"] for x in rows if x["course"] in q),
        key=len,
        default=course if course in q else "",
    )
    if course:
        rows = [x for x in rows if course in x["course"]]
    if op in ("search", "download", "summary", "merge"):
        category = next(
            (
                c
                for c in (
                    "讲义",
                    "作业附件",
                    "实验资料",
                    "阅读材料",
                    "试题",
                    "视频",
                    "课件",
                )
                if c in q
            ),
            None,
        )
        week = re.search(r"第([一二三四五六七八九十两0-9]+)周", q)
        if category and (forced or course or week or category != "课件" or "类型" in q):
            rows = [x for x in rows if x.get("category") == category]
        if week:
            rows = [x for x in rows if x.get("week") == number(week[1])]
            index = 0
    if op in ("news", "todo"):
        span = window(q, now())

        def matches(x):
            if x["kind"] not in ("n", "g") or not relevant(x, q):
                return False
            if not span:
                return True
            if x.get("pending") and x["kind"] == "n" and "发布" not in q:
                s.analyze(x)
            stamp = (
                (None if "发布" in q else x.get("time"))
                or x.get("posted")
                or x.get("version")
            )
            if not stamp:
                return False
            try:
                from datetime import datetime

                at = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
                if not at.tzinfo:
                    at = at.replace(tzinfo=now().tzinfo)
            except ValueError:
                return False
            return span[0] <= at < span[1]

        rows = [x for x in rows if matches(x)]
    if op == "assignments" and re.search("已提交|已交", q) and not pending:
        rows = [x for x in rows if x.get("submitted")]
    if op == "assignments":
        current = now()
        span = window(q, current, days)
        rows = [
            x
            for x in rows
            if x["kind"] == "a"
            and not (pending and x["submitted"])
            and (not span or x["due"] and span[0] <= date(x["due"]) < span[1])
        ]
        def overdue(x):
            return bool(not x["submitted"] and x["due"] and date(x["due"]) <= current)

        rows.sort(
            key=lambda x: (
                bool(x["submitted"]),
                overdue(x),
                not x["due"],
                date(x["due"]) if x["due"] else current,
            )
        )
        late = sum(map(overdue, rows))
        message = f"找到 {len(rows)} 项{'未交' if pending else ''}作业"
        if late:
            message += f"，其中 {late} 项已逾期未交"
        return dict(
            op=op,
            ids=[x["id"] for x in rows],
            steps=["requirements"] if needs_rules or "requirements" in steps else [],
            message=message + "。",
        )
    elif op == "news":
        rows = [
            s.items[n["id"]]
            for n in s.public()["news"]
            if s.items[n["id"]] in rows
            and ("公告" not in q or n["id"].startswith("n"))
            and ("评分" not in q or n["id"].startswith("g"))
        ]
        rows = list({x["id"]: x for x in rows}.values())
        if "最新" in q:
            rows = rows[:1]
        if (
            "todo" in steps
            and len(rows) == 1
            and rows[0]["kind"] == "n"
            and "待办" in q
        ):
            op = "todo"
    elif op == "search":
        files = [
            x
            for x in rows
            if x["kind"] == "f"
            and re.search(
                r"\.(pdf|docx|pptx|txt|md|csv|png|jpg|jpeg)$", x["name"], re.I
            )
        ]
        ids = [x["id"] for x in files]
        query = q + " " + term if term != q else q
        if (course or week or category) and not re.sub(
            r"请|帮我|找出|查找|列出|的|所有|全部|第[一二三四五六七八九十两0-9]+周|有哪些|查看|下载|资料|[？? ]",
            "",
            q.replace(course, "").replace(category or "", ""),
        ):
            return dict(op=op, ids=ids, message=f"找到 {len(ids)} 份资料。")
        if staged:
            # Immediate local matches; the user can expand the search to uncached documents.
            hits = search(files, query, semantic=False)
            follow = ["answer"] if answer or "answer" in steps else []
            for k, word in [
                ("merge", "合并"),
                ("summary", "摘要"),
                ("download", "下载"),
            ]:
                if k in steps and word in q:
                    follow.append(k)
                    break
            return dict(
                op=op,
                steps=follow,
                hits=hits,
                ids=list(dict.fromkeys(h[0] for h in hits)),
                scope=ids,
                query=query,
                remaining=[x["id"] for x in files if "parts" not in x],
            )
        hits = search(s.index(ids), query, root=s.root)
        return dict(op=op, hits=hits, ids=list(dict.fromkeys(h[0] for h in hits)))
    elif op in ["check", "submit", "todo", "delete", "download", "merge", "summary"]:
        kind = (
            "a"
            if op in ["check", "submit"]
            else "n"
            if op in ["todo", "delete"]
            else "f"
        )
        candidates = [x for x in rows if x["kind"] == kind]
        if op == "delete":
            candidates = [x for x in candidates if x["id"] in s.s["todos"]]
        if op == "todo" and "最新" in q:
            latest = next(
                (n["id"] for n in s.s["news"] if s.items.get(n["id"]) in candidates),
                None,
            )
            if latest:
                return dict(op="todo", ids=[latest])
        sel = context[index - 1 : index] if index else context
        rows = [x for x in candidates if x["name"] in q] or [
            s.items[i] for i in sel if s.items.get(i) in candidates
        ]
        if (
            not rows
            and not index
            and not context
            and (course or kind == "n" and "会议" in q)
        ):
            rows = [
                x
                for x in candidates
                if kind != "n"
                or "会议" not in q
                or re.search("会议|展示|会场", x["name"] + x["body"])
            ]
        if not rows and kind == "f" and re.search("全部|所有", q):
            rows = [
                x
                for x in candidates
                if not re.search("课件|讲义|作业附件", q) or x["category"] in q
            ]
        if not rows or (len(rows) > 1 and kind != "f"):
            return dict(
                op="ask",
                next=op,
                ids=[x["id"] for x in candidates],
                message="请选择具体对象，再回复“第几项”。",
            )
    else:
        return dict(op="ask", ids=context, message=(
            "请补充你想查询的内容或要操作的对象。" if ai()
            else "当前使用本地规则，普通问题可在「AI模型」中选择一个模型后再问。"
        ))
    return dict(op=op, ids=list(dict.fromkeys(x["id"] for x in rows)))
