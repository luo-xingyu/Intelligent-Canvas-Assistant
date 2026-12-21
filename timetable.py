"""Read course schedules locally. Import never writes to Canvas."""
import csv
from datetime import datetime, time, timedelta
from io import StringIO, BytesIO
from itertools import islice

from intelligence import now


def schedule(name, raw):
    if not raw or len(raw) > 5 * 1024 * 1024:
        raise ValueError("请选择不超过 5 MB 的课表")
    result = []
    zone = now().tzinfo

    def add(title, start, room):
        if not title or not start:
            raise ValueError("每行都需要课程名和开始时间")
        if isinstance(start, str):
            start = datetime.fromisoformat(start.strip())
        if not isinstance(start, datetime):
            start = datetime.combine(start, time())
        if not start.tzinfo:
            start = start.replace(tzinfo=zone)
        result.append(dict(course=str(title), name=str(title) + (" · " + str(room) if room else ""),
                           due=start.astimezone(zone).isoformat()))
        if len(result) > 2000:
            raise ValueError("单次导入最多 2000 条日程")

    if name.lower().endswith(".ics"):
        from icalendar import Calendar
        from dateutil.rrule import rrulestr
        calendar = Calendar.from_ical(raw)
        for event in calendar.walk("VEVENT"):
            if event.get("STATUS") == "CANCELLED":
                continue
            start = event.decoded("DTSTART")
            dates = [start]
            if "RRULE" in event:
                rule = event["RRULE"]
                if str(rule["FREQ"][0]) not in ("DAILY", "WEEKLY", "MONTHLY", "YEARLY"):
                    raise ValueError("课表重复间隔不能小于一天")
                if any(key.startswith(("BYSECOND", "BYMINUTE", "BYHOUR")) for key in rule):
                    raise ValueError("请先将复杂重复事件展开为单独日程")
                dates = islice(rrulestr(rule.to_ical().decode(), dtstart=start), 2001)
            excluded = event.get("EXDATE", [])
            if not isinstance(excluded, list):
                excluded = [excluded]
            skips = {x.dt for row in excluded for x in row.dts}
            for stamp in dates:
                if stamp not in skips:
                    add(event.get("SUMMARY"), stamp, event.get("LOCATION"))
    else:
        if name.lower().endswith(".xlsx"):
            from openpyxl import load_workbook
            from zipfile import ZipFile
            with ZipFile(BytesIO(raw)) as z:
                if sum(x.file_size for x in z.infolist()) > 40 * 1024 ** 2:
                    raise ValueError("课表解压后超过 40 MB")
            book = load_workbook(BytesIO(raw), read_only=True, data_only=True)
            try:
                rows = list(book.active.iter_rows(max_col=3, max_row=2002, values_only=True))
            finally:
                book.close()
        elif name.lower().endswith(".csv"):
            rows = csv.reader(StringIO(raw.decode("utf-8-sig")))
        else:
            raise ValueError("请选择 ICS、CSV 或 XLSX 文件")
        for i, row in enumerate(rows):
            if not any(row) or (not i and row[0] in ("课程", "课程名", "课程名称")):
                continue
            if len(row) < 2:
                raise ValueError("缺少开始时间")
            add(row[0], row[1], row[2] if len(row) > 2 else "")
    return sorted(result, key=lambda x: x["due"])
