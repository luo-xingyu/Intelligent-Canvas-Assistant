import type { Grade, Rules } from "./gradeMath";
type Group = {
  id?: number | string;
  name: string;
  weight?: number | null;
  rules?: Rules;
};
type GradeEntry = Grade & { id: string; group?: number | string };
type PlanRow = { name: string; credit: number | null; gpa: number | null };
import { useState } from "react";
import { Button, InputNumber, Input, Alert, Checkbox } from "antd";
import { forecast, groupScore } from "./gradeMath";
import { read, write } from "./workspace";
export default function GradeRules({
  official,
  grades,
  course,
}: {
  official?: { weighted: boolean; groups: Group[] };
  grades: GradeEntry[];
  course: string;
}) {
  const [edited, edit] = useState<Record<string, Partial<GradeEntry>>>({});
  const [plan, set] = useState<PlanRow[]>(() =>
    read("gpa.plan", [{ name: course, credit: null, gpa: null }]),
  );
  const [goal, target] = useState(() => read("gpa.goal", 3.5));
  function save(next: PlanRow[]) {
    write("gpa.plan", next);
    set(next);
  }
  function change<K extends keyof PlanRow>(i: number, k: K, v: PlanRow[K]) {
    save(plan.map((r, j) => (i === j ? { ...r, [k]: v } : r)));
  }
  const groups = (
    official?.groups?.length ? official.groups : [{ name: "全部成绩" }]
  ).map((g: Group) => {
    const rows = grades
      .filter((x) => !g.id || String(x.group) === String(g.id))
      .map((x) => ({ ...x, ...edited[x.id] }));
    return { ...g, rows, ...groupScore(rows, g.rules) };
  });
  const sum = (k: "score" | "possible") => groups.reduce((n, g) => n + g[k], 0);
  const used = groups.filter((g) => g.percent != null);
  const weights = used.reduce((n, g) => n + (g.weight || 0), 0);
  const pct = official?.weighted
    ? used.reduce((n, g) => n + (g.percent ?? 0) * (g.weight ?? 0), 0) / weights
    : (100 * sum("score")) / sum("possible");
  const { credits, points, average } = forecast(plan);
  const left = plan
    .filter((r) => (r.credit ?? 0) > 0 && r.gpa == null)
    .reduce((n, r) => n + (r.credit ?? 0), 0);
  const need = left
    ? Math.max(0, (goal * (credits + left) - points) / left)
    : null;
  return (
    <>
      <details className="rule">
        <summary>
          按已评分作业计算
          {Number.isFinite(pct) ? " · " + pct.toFixed(2) + " 分" : ""}
        </summary>
        <small>
          按已评分项目估算，未评分组不计权重。可以改分试算或排除项目，不会写回
          Canvas。
        </small>
        {groups.map((g) => (
          <details key={g.id || g.name}>
            <summary>
              {g.name} ·{" "}
              {g.percent == null ? "暂无成绩" : g.percent.toFixed(2) + "%"}
              {official?.weighted ? " · 权重 " + g.weight + "%" : ""}
            </summary>
            {!!g.excluded.length && (
              <Alert message={"按分组规则剔除：" + g.excluded.join("、")} />
            )}
            {g.rows.map((x) => (
              <div className="flow" key={x.id}>
                <Checkbox
                  disabled={!!x.omit}
                  checked={!x.excused && !x.omit}
                  onChange={(e) =>
                    edit({
                      ...edited,
                      [x.id]: { ...edited[x.id], excused: !e.target.checked },
                    })
                  }
                >
                  {x.name}
                </Checkbox>
                <InputNumber
                  aria-label={x.name + " 试算"}
                  min={0}
                  value={x.score}
                  onChange={(score) =>
                    edit({ ...edited, [x.id]: { ...edited[x.id], score } })
                  }
                />{" "}
                / {x.possible}
              </div>
            ))}
          </details>
        ))}
        <Button type="link" onClick={() => edit({})}>
          恢复原分数
        </Button>
      </details>
      <details className="rule">
        <summary>
          学分与 GPA 推演{average != null ? " · " + average.toFixed(3) : ""}
        </summary>
        <div className="stack">
          <small>
            填写课程学分和对应绩点。可将已修课程合为一行，待修课程只填学分。按学分加权，不自动换算百分制。
          </small>
          {plan.map((r, i) => (
            <div key={i} className="flow">
              <Input
                style={{ width: 130 }}
                value={r.name}
                placeholder="课程"
                onChange={(e) => change(i, "name", e.target.value)}
              />
              <InputNumber
                min={0}
                placeholder="学分"
                aria-label={"学分 " + (i + 1)}
                value={r.credit}
                onChange={(v) => change(i, "credit", v)}
              />
              <InputNumber
                min={0}
                max={5}
                placeholder="绩点"
                aria-label={"绩点 " + (i + 1)}
                value={r.gpa}
                onChange={(v) => change(i, "gpa", v)}
              />
              <Button
                type="text"
                onClick={() => save(plan.filter((_, j) => i !== j))}
              >
                移除
              </Button>
            </div>
          ))}
          <div className="flow">
            <Button
              onClick={() =>
                save([...plan, { name: "", credit: null, gpa: null }])
              }
            >
              添加课程
            </Button>
            目标 GPA{" "}
            <InputNumber
              min={0}
              max={5}
              value={goal}
              onChange={(v) => {
                target(v ?? 0);
                write("gpa.goal", v ?? 0);
              }}
            />
          </div>
          {need !== null && (
            <Alert
              message={
                "剩余 " +
                left +
                " 学分平均绩点需达到 " +
                (Math.ceil(need * 1000 - 1e-8) / 1000).toFixed(3)
              }
            />
          )}
        </div>
      </details>
    </>
  );
}
