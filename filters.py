"""Calendar windows use the same UTC+8 clock as the course dashboard."""

import re
from datetime import timedelta


def number(s):
    if s.isdigit():
        return int(s)
    if "十" in s:
        a, _, b = s.partition("十")
        return (number(a) if a else 1) * 10 + (number(b) if b else 0)
    return "零一二三四五六七八九".index(s.replace("两", "二"))


def window(q, current, days=0):
    day = current.replace(hour=0, minute=0, second=0, microsecond=0)
    start = day
    length = 1
    m = re.search(
        r"(?:(\d{4})年)?([一二三四五六七八九十\d]+)月([一二三四五六七八九十\d]+)[日号]?",
        q,
    )
    week = re.search(r"(上|本|这|下)?(?:周|星期)([一二三四五六日天])?", q)
    horizon = re.search(r"(过去|最近|未来|接下来)?([零一二两三四五六七八九十\d]+)天", q)
    if m:
        start = day.replace(
            year=int(m[1] or day.year), month=number(m[2]), day=number(m[3])
        )
    elif "大后天" in q:
        start += timedelta(days=3)
    elif "后天" in q:
        start += timedelta(days=2)
    elif "明天" in q or "明日" in q:
        start += timedelta(days=1)
    elif "昨天" in q:
        start -= timedelta(days=1)
    elif "今天" in q or "今日" in q:
        pass
    elif week and (week[1] or week[2]):
        start += timedelta(days={"上": -7, "下": 7}.get(week[1], 0) - day.weekday())
        if week[2]:
            start += timedelta(days="一二三四五六日".index(week[2].replace("天", "日")))
        else:
            length = 7
    elif horizon or days:
        delta = timedelta(days=number(horizon[2]) if horizon else days)
        return (
            (current - delta, current)
            if horizon and horizon[1] == "过去"
            else (current, current + delta)
        )
    else:
        return None
    return start, start + timedelta(days=length)


def relevant(x, q):
    for tag, pattern in [
        ("会议", "会议|开会|展示会|会场|研讨会"),
        ("考试", "考试|测验|期末考|期中考"),
        ("答辩", "答辩"),
        ("讲座", "讲座|报告会"),
        ("调课", "调课|停课|补课"),
    ]:
        if tag in q and not re.search(pattern, x["name"] + " " + x["body"]):
            return False
    return True
