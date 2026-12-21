import ImportSchedule from "../features/ImportSchedule";
import {
  study,
  tell,
  addEvent,
  exportCal,
  jump,
  openPlan,
  removeEvent,
  deleteTodo,
} from "../features/workspace";
import { Button, Select, Segmented, Empty } from "antd";
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { date, useData } from "./shared";
import { useAppStore } from "../stores/useAppStore";
import { useCalendarStore } from "../stores/useCalendarStore";
import { api } from "../api/endpoints";
export function dayKey(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function shift(d: Date, n: number) {
  const t = new Date(d);
  t.setDate(t.getDate() + n);
  return t;
}
type Event = {
  name: string;
  due: string;
  course?: string;
  local?: number;
  refs?: string[];
  id?: string;
  kind?: string;
};
export default function CalendarPage() {
  const data = useData(),
    { names, date: scheduled } = useAppStore(),
    plans = useCalendarStore((s) => s.events);
  const [params, go] = useSearchParams(),
    [course, filter] = useState(""),
    [mode, view] = useState("月"),
    [extra, lessons] = useState<Event[]>([]);
  const key = params.get("day") || scheduled || dayKey(new Date()),
    d = new Date(key + "T12:00"),
    month = mode === "月",
    list = mode === "日程";
  const start = month ? new Date(d.getFullYear(), d.getMonth(), 1) : d,
    first = shift(start, -((start.getDay() + 6) % 7));
  const select = (x: Date) => go({ day: dayKey(x) });
  useEffect(() => {
    study.day(key, course);
  }, [course, key]);
  const events = [
    ...Object.values(data.items).filter((x) => x.kind === "a" && x.due),
    ...Object.values(data.todos).map((t) => ({ ...t, due: t.at || t.time })),
    ...plans,
    ...extra,
  ] as Event[];
  const sorted = events
    .filter((x) => x.due && (!course || x.course === course))
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
  const rows = sorted.filter((x) =>
    list ? dayKey(new Date(x.due)) >= key : dayKey(new Date(x.due)) === key,
  );
  return (
    <div className="sheet">
      <div className="flow calendarTools">
        <Button onClick={() => select(new Date())}>今天</Button>
        {[-1, 1].map((n) => (
          <Button
            key={n}
            onClick={() =>
              select(
                month
                  ? new Date(d.getFullYear(), d.getMonth() + n, 1)
                  : shift(d, 7 * n),
              )
            }
          >
            {n < 0 ? "‹" : "›"}
          </Button>
        ))}
        <b>
          {d.getFullYear()} 年 {d.getMonth() + 1} 月
        </b>
        <Select
          style={{ minWidth: 130 }}
          placeholder="全部课程"
          value={course || undefined}
          allowClear
          options={names.map((value) => ({ value, label: value }))}
          onChange={(v) => filter(v || "")}
        />
        <Segmented
          data-testid="calendar-view"
          options={["月", "周", "日程"]}
          value={mode}
          onChange={view}
        />
        {data.live && (
          <Button
            onClick={async () => {
              const rows = await api("calendar");
              lessons(rows);
              study.lessons(rows);
              tell("读取到 " + rows.length + " 项");
            }}
          >
            读取学校日程
          </Button>
        )}
        <Button
          type="primary"
          data-testid="add-event"
          onClick={() => addEvent()}
        >
          添加日程
        </Button>
        <ImportSchedule />
        <Button onClick={exportCal}>导出 ICS</Button>
      </div>
      {!list && (
        <div className="calendarGrid">
          {[..."一二三四五六日"].map((t) => (
            <small key={t}>{t}</small>
          ))}
          {Array.from({ length: month ? 42 : 7 }, (_, i) => {
            const date = shift(first, i),
              day = dayKey(date),
              items = sorted.filter((x) => dayKey(new Date(x.due)) === day);
            return (
              <button
                key={day}
                className={
                  month && date.getMonth() !== d.getMonth()
                    ? "otherMonth"
                    : undefined
                }
                aria-current={day === dayKey(new Date()) ? "date" : undefined}
                title={items
                  .map(
                    (x) =>
                      x.name +
                      " · " +
                      new Date(x.due).toLocaleTimeString("zh-CN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                  )
                  .join("\n")}
                data-testid={"day-" + day}
                aria-pressed={key === day}
                onClick={() => select(date)}
              >
                <b>{date.getDate()}</b>
                {items.length > 1 && (
                  <small className="eventCount">{items.length} 项</small>
                )}
                {items.slice(0, 3).map((x, j) => (
                  <span
                    key={j}
                    className={
                      x.kind === "a" ? "deadline" : x.local ? "plan" : ""
                    }
                  >
                    {x.name}
                  </span>
                ))}
                {items.length > 3 && <small>+{items.length - 3} 更多</small>}
              </button>
            );
          })}
        </div>
      )}
      <h3>
        {key} {list ? "起" : ""}
      </h3>
      {rows.map((x, i) => (
        <div key={i} className="resource">
          <span>
            {x.name}
            <small>
              {date(x.due)} {x.course}
            </small>
          </span>
          {x.kind === "a" && x.id && (
            <Button onClick={() => jump(x.id!)}>查看作业</Button>
          )}
          {x.local ? (
            <>
              {!!x.refs?.length && (
                <Button onClick={() => openPlan(x.local!)}>打开复习材料</Button>
              )}
              <Button onClick={() => removeEvent(x.local!)}>删除</Button>
            </>
          ) : (
            x.id &&
            data.todos[x.id] && (
              <Button onClick={() => deleteTodo(x.id!)}>删除待办</Button>
            )
          )}
        </div>
      ))}
      {!rows.length && <Empty description="没有安排" />}
    </div>
  );
}
