import {
  ArrowRight,
  ClipboardList,
  Bell,
  FileText,
  CheckCircle2,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { Assignment, Snapshot, Item } from "../types/canvas";
import { useCalendarStore } from "../stores/useCalendarStore";
import { useAppStore } from "../stores/useAppStore";
import CoursesPage from "./CoursesPage";
const date = (d: string) =>
  new Date(d).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export default function OverviewPage({ data }: { data: Snapshot }) {
  const items = Object.values(data.items),
    pending = items.filter(
      (i): i is Assignment => i.kind === "a" && !i.submitted,
    );
  const now = Date.now(),
    due = (x: Assignment) => (x.due ? Date.parse(x.due) : Infinity);
  pending.sort(
    (a, b) => Number(due(a) < now) - Number(due(b) < now) || due(a) - due(b),
  );
  const upcoming = pending.filter(
    (x) => due(x) >= now && due(x) < now + 7 * 86400000,
  );
  const news = items
    .filter((x) => x.kind === "n")
    .sort((a, b) => (b.posted || "").localeCompare(a.posted || ""));
  const plans = useCalendarStore((s) => s.events)
    .filter((x) => Date.parse(x.due) > now)
    .sort((a, b) => a.due.localeCompare(b.due));
  const names = useAppStore((s) => s.names);
  const recent: string[] = JSON.parse(
    localStorage.getItem("canvas.chat.v1." + data.profile + ".recent") || "[]",
  );
  function rows(title: string, path: string, list: Item[]) {
    return (
      <section className="sheet">
        <h2>
          {title}
          <Link to={path}>
            查看全部 <ArrowRight />
          </Link>
        </h2>
        {list.slice(0, 5).map((x) => {
          const Icon =
            x.kind === "a" ? ClipboardList : x.kind === "n" ? Bell : FileText;
          const time = x.kind === "a" ? x.due : x.posted;
          return (
            <button
              className="resource"
              key={x.id}
              data-testid={"resource-" + x.id}
              onClick={() => jump(x.id)}
            >
              <Icon />
              <span>
                <b>{x.name}</b>
                <small>{x.course}</small>
              </span>
              <small
                className={
                  x.kind === "a" && due(x) < now + 86400000 ? "urgent" : ""
                }
              >
                {time
                  ? date(time) + (x.kind === "a" ? " 截止" : "")
                  : x.kind === "a"
                    ? "未设截止时间"
                    : ""}
              </small>
            </button>
          );
        })}
        {!list.length && (
          <small>
            <CheckCircle2 /> 暂无{title}
          </small>
        )}
      </section>
    );
  }
  return (
    <>
      {!data.live && (
        <div className="demoNote">
          正在浏览演示课程
          <button onClick={() => connections()} data-testid="connect">
            连接我的 Canvas →
          </button>
        </div>
      )}
      <div className="split">
        <div className="stack">
          <div className="summary">
            <h2>
              未来 7 天
              <Link to="/calendar">
                学习日历 <ArrowRight />
              </Link>
            </h2>
            <div>
              {[
                ["即将截止", upcoming.length, "/assignments"],
                ["全部待交", pending.length, "/assignments"],
                ["在读课程", names.length, "/courses"],
              ].map(([title, n, path]) => (
                <Link key={title} to={String(path)}>
                  <strong>{n}</strong>
                  {title}
                </Link>
              ))}
            </div>
          </div>
          {rows("待交作业", "/assignments", pending)}
          {plans.length > 0 && (
            <section className="sheet">
              <h2>
                我的安排<Link to="/calendar">学习日历</Link>
              </h2>
              {plans.slice(0, 4).map((x) => (
                <Link className="resource" key={x.local} to="/calendar">
                  {x.name}
                  <small>{date(x.due)}</small>
                </Link>
              ))}
            </section>
          )}
          {rows(
            "最近阅读",
            "/files",
            recent.map((id) => data.items[id]).filter(Boolean),
          )}
        </div>
        <div className="stack">
          {rows("最新公告", "/updates", news)}
          <div>
            <h2>我的课程</h2>
            <CoursesPage />
          </div>
        </div>
      </div>
    </>
  );
}
