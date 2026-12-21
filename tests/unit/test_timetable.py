from timetable import schedule


def test_ics_exceptions_and_timezone():
    events = schedule("week.ics", b"""BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
SUMMARY:AI
DTSTART:20260901T010000Z
RRULE:FREQ=WEEKLY;COUNT=3
EXDATE:20260908T010000Z
END:VEVENT
END:VCALENDAR""")
    assert [row["due"] for row in events] == [
        "2026-09-01T09:00:00+08:00", "2026-09-15T09:00:00+08:00"
    ]


def test_schedule_csv():
    events = schedule("schedule.csv", "课程,开始时间,地点\n算法,2026-09-02 10:00,东中院".encode())
    assert events[0]["name"] == "算法 · 东中院"
