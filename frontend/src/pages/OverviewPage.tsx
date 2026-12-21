import { resourceLabel } from "../features/resourceLabel";
import { TodayUpdates } from "../features/StudyUpdates";
import {
  jump,
  connections,
  dock,
  openPlan,
  previewFile,
  review,
} from "../features/workspace";
import { Due, courseColor, pref } from "./shared";
import { dayKey, shift } from "./CalendarPage";
import { useState } from "react";
import { Button, Select } from "antd";
import { set } from "../stores/useAppStore";
import FileTypeIcon from "../components/common/FileTypeIcon";
import ReviewPlanModal from "../components/overlays/ReviewPlanModal";
import { ArrowRight, ClipboardList, Bell, FileText, Inbox } from "lucide-react";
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
  const onlyOverdue = pending.length > 0 && pending.every((x) => due(x) <= now);
  const weekEnd = shift(new Date(now), 7).setHours(0, 0, 0, 0);
  const upcoming = pending.filter((x) => due(x) >= now && due(x) < weekEnd);
  const news = items
    .filter((x) => x.kind === "n")
    .sort((a, b) => (b.posted || "").localeCompare(a.posted || ""));
  const plans = useCalendarStore((s) => s.events)
    .filter((x) => Date.parse(x.due) > now)
    .sort((a, b) => a.due.localeCompare(b.due));
  const names = useAppStore((s) => s.names);
  const [chosen, choose] = useState(names[0]),
    [plan, edit] = useState(false);
  const refs = ["n", "g", "a", "f"].flatMap((k) =>
    items
      .filter((i) => i.course === chosen && i.kind === k)
      .slice(0, k === "f" ? 6 : 2)
      .map((i) => i.id),
  );
  const read = pref<string[]>("zhike.read." + data.profile, []);
  const unread = new Set(
    data.news
      ?.filter(
        (n) =>
          !read.includes(n.id + "@" + n.at) && data.items[n.id]?.kind === "n",
      )
      .map((n) => n.id),
  ).size;
  const recent: string[] = JSON.parse(
    localStorage.getItem("canvas.chat.v1." + data.profile + ".recent") || "[]",
  );
  const reading = recent
    .map((id) => data.items[id])
    .filter((x) => x?.kind === "f");
  const materials = items
    .filter((x) => x.kind === "f")
    .sort((a, b) => (b.modified || "").localeCompare(a.modified || ""));
  const displayedFiles = (reading.length ? reading : materials).slice(0, 3);
  const handled = pref<string[]>(
    "canvas.chat.v1." + data.profile + ".handledUpdates",
    [],
  );
  const changes = (data.courseUpdates || []).filter(
    (x) => !handled.includes(x.at),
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
        {list.slice(0, 4).map((x) => {
          const Icon =
            x.kind === "a" ? ClipboardList : x.kind === "n" ? Bell : FileText;
          const page =
            x.kind === "f" && /\.pdf$/i.test(x.name)
              ? pref(`canvas.chat.v1.${data.profile}.${x.id}.readingPage`, 1)
              : undefined;
          const summary =
            x.kind === "f" &&
            changes.find((change) => change.id === x.id)?.summary;
          const time = x.kind === "a" ? x.due : x.posted;
          return (
            <button
              className="resource"
              key={x.id}
              data-testid={"resource-" + x.id}
              onClick={() =>
                x.kind === "n"
                  ? set({ drawer: { article: x.id } })
                  : x.kind === "f"
                    ? previewFile(x.id, page)
                    : jump(x.id)
              }
            >
              {x.kind === "f" ? <FileTypeIcon name={x.name} /> : <Icon />}
              <span>
                <b>{x.name}</b>
                {summary && <small>{summary}</small>}
                <small>
                  {resourceLabel(x)}
                  {page && reading.length > 0 ? " · 第 " + page + " 页" : ""}
                </small>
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
            <Inbox /> 暂无{title}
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
      <div className="homeFlow">
        <div className="summary homeWeek">
          <h2>
            未来 7 天
            <Link to="/calendar">
              学习日历 <ArrowRight />
            </Link>
          </h2>
          <div>
            <Link to="/assignments">
              <strong>{upcoming.length}</strong>7 天内待交
            </Link>
            <Link to="/assignments">
              <strong>
                {upcoming.filter((x) => due(x) - now < 86400000).length}
              </strong>
              24 小时内
            </Link>
            <Link to="/updates">
              <strong>{unread}</strong>未读公告
            </Link>
            <Link to="/files">
              <strong>
                {items.filter((x) => x.kind === "f" && x.cached).length}
              </strong>
              已缓存资料
            </Link>
          </div>
          <div className="weekStrip">
            {Array.from({ length: 7 }, (_, i) => {
              const day = shift(new Date(), i),
                key = dayKey(day),
                n = upcoming.filter(
                  (x) => dayKey(new Date(x.due!)) === key,
                ).length;
              return (
                <Link
                  key={key}
                  className={n ? "hasDue" : ""}
                  data-testid={"deadline-" + i}
                  to={"/calendar?day=" + key}
                >
                  <small>
                    {i ? "周" + "日一二三四五六"[day.getDay()] : "今天"}
                  </small>
                  <b>{day.getDate()}</b>
                  <i>{n ? n + " 项" : ""}</i>
                </Link>
              );
            })}
          </div>
        </div>
        <TodayUpdates
          data={{
            ...data,
            courseUpdates: changes.filter(
              (x) => !displayedFiles.some((f) => f.id === x.id),
            ),
          }}
        />
        <div className="homeColumns">
          <div className="stack">
            <section className="sheet">
              <h2>
                {onlyOverdue ? "已逾期未交" : "下一步要做"}
                <Link to="/assignments">
                  全部作业 <ArrowRight />
                </Link>
              </h2>
              {onlyOverdue && (
                <small>能否补交请查看 Canvas 原文或联系老师。</small>
              )}
              {pending.slice(0, 6).map((x) => (
                <div key={x.id} className="resource">
                  <span
                    className="monogram"
                    style={{ color: courseColor(x.course) }}
                  >
                    {x.course.slice(0, 2)}
                  </span>
                  <button
                    className="resourceLink"
                    data-testid={"resource-" + x.id}
                    onClick={() => jump(x.id)}
                  >
                    <b>{x.name}</b>
                    <small>
                      {x.course} · {x.due ? date(x.due) : "未设截止时间"}
                    </small>
                  </button>
                  <div className="quick">
                    <Button
                      size="small"
                      onClick={() => {
                        set({ checkTarget: x.id });
                        jump(x.id);
                      }}
                    >
                      自查
                    </Button>
                    <Button size="small" onClick={() => dock([x.id])}>
                      问 AI
                    </Button>
                  </div>
                  <Due x={x} />
                </div>
              ))}
              {!pending.length && <small>当前没有待交作业</small>}
            </section>
            {plans.length > 0 && (
              <section className="sheet">
                <h2>
                  我的安排<Link to="/calendar">学习日历</Link>
                </h2>
                {plans.slice(0, 4).map((x) => (
                  <div className="resource" key={x.local}>
                    {x.name}
                    <small>{x.due ? date(x.due) : "未设截止时间"}</small>
                    {x.refs?.length ? (
                      <Button onClick={() => openPlan(x.local)}>
                        打开复习材料
                      </Button>
                    ) : null}
                  </div>
                ))}
              </section>
            )}
            {rows(
              reading.length ? "继续阅读" : "课程资料",
              "/files",
              displayedFiles,
            )}
          </div>
          <div className="stack">
            {rows("最新公告", "/updates", news)}
            <section className="sheet reviewTools">
              <h2>考前复习助手</h2>
              <Select
                style={{ width: "100%" }}
                value={chosen}
                placeholder="选择课程"
                onChange={choose}
                options={names.map((value) => ({ value, label: value }))}
              />
              <div className="flow filterRow">
                <Button
                  type="primary"
                  disabled={!chosen}
                  onClick={() => review(chosen)}
                >
                  生成复习提纲
                </Button>
                <Button disabled={!chosen} onClick={() => edit(true)}>
                  安排复习
                </Button>
              </div>
              <small>已选 {refs.length} 份资料、作业和反馈</small>
              {plan && <ReviewPlanModal ids={refs} close={() => edit(false)} />}
            </section>

            <div className="homeCourses">
              <h2>
                我的课程
                <Link to="/courses">
                  查看全部 <ArrowRight />
                </Link>
              </h2>
              <CoursesPage compact />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
