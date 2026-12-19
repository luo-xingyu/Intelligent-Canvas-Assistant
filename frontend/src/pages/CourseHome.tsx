import { useState } from "react";
import { Button, Empty, Input } from "antd";
import { Bell, ClipboardList, FileText, Search } from "lucide-react";
import { dock, jump } from "../features/workspace";
import { date, Due, pref, useProfile, useData } from "./shared";
import type { Item } from "../types/canvas";

function stamp(x: Item) {
  return Date.parse((x.kind === "f" ? x.modified : x.posted) || "") || 0;
}
export default function CourseHome({ rows }: { rows: Item[] }) {
  const [q, search] = useState("");
  const data = useData();
  const recent = pref<string[]>(useProfile() + "recent", [])
    .map((id) => data.items[id])
    .filter((x) => rows.includes(x) && x.kind === "f")
    .slice(0, 3);
  const overdue = rows.filter(
    (x) =>
      x.kind === "a" &&
      !x.submitted &&
      x.due &&
      Date.parse(x.due) <= Date.now(),
  );
  const pending = rows
    .filter(
      (x) =>
        x.kind === "a" &&
        !x.submitted &&
        (!x.due || Date.parse(x.due) > Date.now()),
    )
    .sort((a, b) =>
      ((a.kind === "a" && a.due) || "z").localeCompare(
        (b.kind === "a" && b.due) || "z",
      ),
    );
  const term = q.trim().toLowerCase();
  const matches = rows
    .filter((x) =>
      term
        ? [x.name, x.body, x.module].some((s) =>
            s?.toLowerCase().includes(term),
          )
        : x.kind === "n" || x.kind === "f",
    )
    .sort((a, b) => stamp(b) - stamp(a));
  function list(title: string, entries: Item[], empty: string) {
    return (
      <section className="sheet">
        <h2>{title}</h2>
        {entries.map((x) => {
          const Icon =
            x.kind === "a" ? ClipboardList : x.kind === "n" ? Bell : FileText;
          return (
            <button className="resource" key={x.id} onClick={() => jump(x.id)}>
              <Icon size={18} />
              <span>
                <b>{x.name}</b>
                <small>
                  {
                    {
                      a: "作业",
                      n: "公告",
                      f:
                        x.kind === "f"
                          ? x.folder ||
                            x.module ||
                            (x.week ? "第 " + x.week + " 周" : x.category) ||
                            "资料"
                          : "资料",
                      g: "反馈",
                    }[x.kind]
                  }
                  {x.kind === "a"
                    ? " · " + date(x.due)
                    : stamp(x)
                      ? " · " + date(new Date(stamp(x)).toISOString())
                      : ""}
                </small>
              </span>
              {x.kind === "a" && <Due x={x} />}
            </button>
          );
        })}
        {!entries.length && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} />
        )}
      </section>
    );
  }
  return (
    <div className="stack">
      <div style={{ display: "flex", gap: 12 }}>
        <Input
          allowClear
          prefix={<Search size={16} />}
          placeholder="查找本课资料名称、公告、作业和反馈"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {term && matches.length > 0 && (
          <Button
            onClick={() =>
              dock(
                matches.slice(0, 12).map((x) => x.id),
                q,
              )
            }
          >
            问助手 · 前 {Math.min(matches.length, 12)} 项
          </Button>
        )}
      </div>
      {term ? (
        list("搜索结果 · " + matches.length, matches, "没有找到相关内容")
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))",
            gap: 16,
            alignItems: "start",
          }}
        >
          {list("最近资料与公告", matches.slice(0, 6), "暂无资料或公告")}
          <div className="stack">
            {list(
              "待交作业",
              [...pending, ...overdue].slice(0, 4),
              "没有待交作业",
            )}
            {!!overdue.length && (
              <small>已过截止时间、尚未提交：{overdue.length} 项</small>
            )}
            {recent.length > 0 && list("继续阅读", recent, "")}
          </div>
        </div>
      )}
    </div>
  );
}
