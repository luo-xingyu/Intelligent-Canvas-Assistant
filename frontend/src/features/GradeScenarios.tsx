import { InputNumber, Button, Alert, Input } from "antd";
import { useState } from "react";
import { read, write } from "./workspace";
type Projection = { name: string; weight: number | null; score: number | null };
type Props = { groups: Omit<Projection, "score">[]; course: string };
export default function GradeScenarios({ groups, course }: Props) {
  const key = "projection." + course;
  const [local, set] = useState<Projection[]>(() => read(key));
  const [goal, target] = useState(90);
  const rows: Projection[] = local.length
    ? local
    : groups.length
      ? groups.map((g) => ({ name: g.name, weight: g.weight, score: null }))
      : [
          { name: "平时", weight: 50, score: null },
          { name: "期末", weight: 50, score: null },
        ];
  function save(next: Projection[]) {
    set(next);
    write(key, next);
  }
  function change<K extends keyof Projection>(
    i: number,
    field: K,
    value: Projection[K],
  ) {
    save(rows.map((x, j) => (i === j ? { ...x, [field]: value } : x)));
  }
  const weight = rows.reduce((sum, x) => sum + (x.weight || 0), 0);
  const left = rows.reduce(
    (sum, x) => sum + (x.score == null ? x.weight || 0 : 0),
    0,
  );
  const total = rows.reduce(
    (sum, x) => sum + ((x.score || 0) * (x.weight || 0)) / 100,
    0,
  );
  const need = left
    ? Math.max(0, Math.ceil(((goal - total) * 10000) / left - 1e-8) / 100)
    : 0;
  return (
    <details className="rule">
      <summary>按考核项目试算</summary>
      <div className="stack">
        <small>各项成绩按百分制填写，留空表示尚未评分。只保存在本机。</small>
        {rows.map((x, i) => (
          <div key={i} className="flow">
            <Input
              aria-label={"项目 " + (i + 1)}
              value={x.name}
              style={{ width: 135 }}
              onChange={(e) => change(i, "name", e.target.value)}
            />
            <InputNumber
              aria-label={"权重 " + (i + 1)}
              value={x.weight}
              min={0}
              max={100}
              addonAfter="%"
              onChange={(v) => change(i, "weight", v)}
            />
            <InputNumber
              aria-label={"成绩 " + (i + 1)}
              value={x.score}
              placeholder="未评分"
              min={0}
              max={100}
              onChange={(v) => change(i, "score", v)}
            />
            <Button
              type="text"
              disabled={rows.length === 1}
              onClick={() => save(rows.filter((_, j) => i !== j))}
            >
              移除
            </Button>
          </div>
        ))}
        <div className="flow">
          <Button
            onClick={() =>
              save([...rows, { name: "", weight: 0, score: null }])
            }
          >
            添加项目
          </Button>
          <Button onClick={() => save([])}>重置权重</Button>
          目标{" "}
          <InputNumber
            aria-label="目标分数"
            value={goal}
            min={0}
            max={100}
            onChange={(v) => target(v ?? 0)}
          />
        </div>
        <Alert
          message={
            Math.abs(weight - 100) > 0.00001
              ? "权重合计 " + weight + "%，请调整至 100%"
              : !left
                ? "预计总评 " + total.toFixed(2)
                : need > 100
                  ? "按当前权重，剩余项目满分也无法达标"
                  : "剩余项目加权平均至少 " + need + " 分"
          }
        />
      </div>
    </details>
  );
}
