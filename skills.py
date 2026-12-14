from intelligence import ai, model, now, date, search
import re


def route(s, q, context):
    rows = list(s.items.values())
    op = ""
    days = 0
    index = 0
    course = ""
    term = q
    if ai():
        intent = model(
            '识别意图，输出 {"op":"assignments|news|todo|delete|check|submit|search|download|merge|summary|ask","days":0,"index":0,"course":"","term":"检索词","missing":false}。index为上次结果序号从1起，0表示未指定。days为未来天数。',
            [q, [s.items[i]["name"] for i in context if i in s.items]],
        )
        op = intent["op"]
        days = int(intent.get("days") or 0)
        index = int(intent.get("index") or 0)
        course = intent.get("course") or ""
        term = intent.get("term") or q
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
            ("提交(?!格式|要求)", "submit"),
            ("课件|资料|查找|讲义|材料|找", "search"),
            ("作业", "assignments"),
        ]:
            if re.search(pattern, q):
                op = key
                break
        days = 3 if "三天" in q or "3天" in q else 0
        m = re.search("第([一二三四五六七八九]|[0-9]+)", q)
        if m:
            index = (
                int(m[1]) if m[1].isdigit() else "一二三四五六七八九".index(m[1]) + 1
            )
        course = next((r["course"] for r in rows if r["course"] in q), "")
    if course:
        rows = [x for x in rows if course in x["course"]]
    if op == "assignments":
        end = now().replace(hour=0, minute=0, second=0, microsecond=0)
        from datetime import timedelta

        end = (
            end + timedelta(days=7 - end.weekday())
            if "本周" in q
            else now() + timedelta(days=days)
        )
        rows = [
            x
            for x in rows
            if x["kind"] == "a"
            and not (x["submitted"] and re.search("未|没", q))
            and (
                not days
                and "本周" not in q
                or x["due"]
                and now() <= date(x["due"]) < end
            )
        ]
        rows.sort(key=lambda x: x["due"] or "z")
    elif op == "news":
        rows = [
            s.items[n["id"]]
            for n in s.public()["news"]
            if s.items[n["id"]] in rows
            and ("公告" not in q or n["id"].startswith("n"))
            and ("评分" not in q or n["id"].startswith("g"))
        ]
        if "最新" in q:
            rows = rows[:1]
    elif op == "search":
        hits = search([x for x in rows if x["kind"] == "f"], term)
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
        if not rows or (len(rows) > 1 and kind != "f"):
            return dict(
                op="ask",
                next=op,
                ids=[x["id"] for x in candidates],
                message="请选择具体对象，再回复“第几项”。",
            )
    else:
        return dict(
            op="ask", ids=context, message="要查作业、查看公告，还是检索课程资料？"
        )
    return dict(op=op, ids=list(dict.fromkeys(x["id"] for x in rows)))
