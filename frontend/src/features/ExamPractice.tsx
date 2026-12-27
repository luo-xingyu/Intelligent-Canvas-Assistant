import type { Card } from "./Cards";
import type { Material } from "../types/canvas";
import type { Plan } from "../stores/useCalendarStore";
import type { Dayjs } from "dayjs";
import { useState, useEffect } from "react";
import { Button, Input, InputNumber, DatePicker, Alert, Progress } from "antd";
import { read, study, tell } from "./workspace";
import { gradeCard } from "./repetition";

export function ReviewPlan({
  course,
  files,
  done,
  close,
}: {
  course: string;
  files: Material[];
  done: string[];
  close: () => void;
}) {
  const [until, pick] = useState<Dayjs | null>(null);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const days = until
    ? Math.round((until.startOf("day").valueOf() - start.getTime()) / 86400000)
    : 0;
  const pending = files.filter((x) => !done.includes(x.rev ?? ""));
  const wrong = read<Card[]>("cards." + course).filter((x) => x.wrong);
  const sources = new Set(wrong.map((c) => c.source?.file));
  const ordered = pending.sort(
    (a, b) => Number(sources.has(b.id)) - Number(sources.has(a.id)),
  );
  function create() {
    const n = Math.min(days, ordered.length),
      now = Date.now(),
      events = [];
    const existing = read<Plan[]>("events");
    for (let i = 0; i < n; i++) {
      const day = new Date(start);
      day.setDate(day.getDate() + i);
      day.setHours(19);
      if (day.getTime() < now) day.setTime(now + 600000);
      const bundle = ordered.slice(
        Math.floor((i * ordered.length) / n),
        Math.floor(((i + 1) * ordered.length) / n),
      );
      const name =
        "复习 · " +
        bundle[0].name +
        (bundle.length > 1 ? " 等 " + bundle.length + " 份" : "");
      if (
        !existing.some(
          (x) =>
            x.course === course &&
            x.name === name &&
            new Date(x.due).toDateString() === day.toDateString(),
        )
      )
        events.push({
          name,
          course,
          refs: bundle.map((x) => x.id),
          local: now + i,
          due: day.toISOString(),
        });
    }
    if (!events.length) return tell("日历中已有这些安排");
    close();
    study.calendar(events);
    tell("已添加 " + events.length + " 天复习安排");
  }
  return (
    <details className="rule">
      <summary>安排考前复习 · {pending.length} 份未复习</summary>
      <p>
        按剩余天数分配未复习资料，错题涉及的课件优先。默认每天
        19:00，不含考试当天。
      </p>
      <div className="flow">
        <DatePicker
          placeholder="考试日期"
          onChange={pick}
          disabledDate={(d) => d.valueOf() <= start.getTime()}
        />
        <Button onClick={create} disabled={days < 1 || !pending.length}>
          加入学习日历
        </Button>
      </div>
      {days > 0 && (
        <p>
          还剩 {days} 天，每天约 {Math.ceil(pending.length / days)} 份。
        </p>
      )}
    </details>
  );
}
export function ExamPractice({
  deck,
  save,
}: {
  deck: Card[];
  save: (rows: Card[]) => void;
}) {
  const [minutes, duration] = useState(15),
    [end, setEnd] = useState(0),
    [now, tick] = useState(Date.now),
    [paper, start] = useState<Card[]>([]),
    [answers, set] = useState<Record<string, string>>({}),
    [marked, mark] = useState<Record<string, boolean>>({});
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  useEffect(() => {
    if (!end) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [end]);
  const weak = new Map();
  for (const c of deck.filter((x) => x.wrong)) {
    const label = c.source?.name || "自建题";
    weak.set(label, (weak.get(label) || 0) + 1);
  }
  function finish() {
    const graded = deck.map((c) =>
      marked[c.id] === undefined ? c : gradeCard(c, !marked[c.id]),
    );
    save(graded);
    start([]);
    setEnd(0);
    tell("已更新自测记录与错题");
  }
  return (
    <details className="rule">
      <summary>限时模拟 · 薄弱知识点</summary>
      {weak.size > 0 && (
        <p>
          错题集中在：
          {[...weak]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([name, n]) => name + "（" + n + "）")
            .join("、")}
        </p>
      )}
      {!paper.length ? (
        <div className="flow">
          <InputNumber
            min={1}
            max={180}
            value={minutes}
            onChange={(v) => duration(v ?? 1)}
            suffix="分钟"
          />
          <Button
            disabled={!minutes}
            onClick={() => {
              const t = Date.now();
              tick(t);
              setEnd(t + minutes * 60000);
              start(
                [...deck]
                  .sort((a, b) => Number(!!b.wrong) - Number(!!a.wrong))
                  .slice(0, 10),
              );
              set({});
              mark({});
            }}
          >
            开始模拟（最多 10 题）
          </Button>
        </div>
      ) : (
        <>
          <Alert
            message={
              left
                ? "剩余 " + Math.floor(left / 60) + " 分 " + (left % 60) + " 秒"
                : "对照参考答案自行评分，不会提交到 Canvas。"
            }
          />
          <Progress
            percent={Math.round(
              (100 * Object.keys(marked).length) / paper.length,
            )}
            showInfo={false}
          />
          {paper.map((x, i) => (
            <div key={x.id}>
              <p>
                {i + 1}. {x.q}
              </p>
              <Input.TextArea
                rows={2}
                disabled={!left}
                value={answers[x.id]}
                onChange={(e) => set({ ...answers, [x.id]: e.target.value })}
              />
              {!left && (
                <>
                  <p>参考答案：{x.a}</p>
                  <small>{x.source?.name}</small>
                  <div className="flow">
                    {[true, false].map((ok) => (
                      <Button
                        key={String(ok)}
                        type={marked[x.id] === ok ? "primary" : "default"}
                        onClick={() => mark({ ...marked, [x.id]: ok })}
                      >
                        {ok ? "答对" : "加入错题"}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ))}
          {left ? (
            <Button onClick={() => setEnd(0)}>结束作答</Button>
          ) : (
            <Button
              disabled={Object.keys(marked).length < paper.length}
              onClick={finish}
            >
              保存自评 · 答对 {Object.values(marked).filter(Boolean).length} /{" "}
              {paper.length}
            </Button>
          )}
        </>
      )}
    </details>
  );
}
