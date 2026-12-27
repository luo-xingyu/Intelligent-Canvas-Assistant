import type { Snapshot, Item, Assignment, Draft } from "../types/canvas";
import { ReviewPlan } from "./ExamPractice";
import Cards from "./Cards";
import {
  Button,
  Alert,
  Empty,
  Tag,
  Checkbox,
  Modal,
  Select,
  Input,
} from "antd";
import { useState } from "react";
import { review, read, write, jump, dock, previewFile } from "./workspace";
import { pin } from "./StudyTabs";
import { PlayLesson, historyList } from "./CampusPreview";
import { api } from "../api/endpoints";
export function TodayUpdates({ data }: { data: Snapshot }) {
  const [hidden, hide] = useState(() => read("handledUpdates"));
  const fresh = (data.courseUpdates || []).filter(
    (x) => !hidden.includes(x.at),
  );
  const recent = historyList()
    .filter((x) => x.time > 0)
    .slice(0, 1);
  if (!fresh.length && !recent.length) return null;
  return (
    <section className="sheet">
      <h2>学习动态</h2>
      {fresh.slice(0, 2).map((x) => (
        <div className="resource" key={x.at}>
          <span>
            <Button type="link" onClick={() => jump(x.id)}>
              {x.name}
            </Button>
            <small>
              {data.items[x.id]?.course} · {x.summary}
            </small>
          </span>
          <Button
            type="text"
            onClick={() => {
              const next = [x.at, ...hidden].slice(0, 100);
              hide(next);
              write("handledUpdates", next);
            }}
          >
            知道了
          </Button>
        </div>
      ))}
      {recent.map((lesson) => (
        <div key={lesson.id} className="resource">
          <span>
            {lesson.name}
            <small>继续观看</small>
          </span>
          <PlayLesson lesson={lesson} />
        </div>
      ))}
    </section>
  );
}
export function WorkContext({ a, data }: { a: Assignment; data: Snapshot }) {
  const [receipt, report] = useState<{ id: string; text: string } | null>(null);
  const [checking, check] = useState(false);
  const drafts = data.draftHistory?.[a.id] || [];
  const changes = data.courseUpdates?.find((n) => n.id === a.id);
  const grade = data.items["g" + a.id.slice(1)];
  const keys =
    (a.name + " " + (a.body || ""))
      .toLowerCase()
      .match(/[a-z]{3,}|(?=[\u4e00-\u9fff]{2})[\u4e00-\u9fff]{2}/g) || [];
  const related = Object.values(data.items)
    .filter(
      (x) =>
        ["n", "f"].includes(x.kind) &&
        x.course === a.course &&
        !a.attachments.includes(x.id),
    )
    .map((x) => ({
      x,
      n: [...new Set(keys)].filter((k) =>
        (x.name + " " + (x.module || "")).toLowerCase().includes(k),
      ).length,
    }))
    .filter((r) => r.n)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4);
  const videos = historyList()
    .filter((v) => keys.some((k) => v.name.toLowerCase().includes(k)))
    .slice(0, 3);
  return (
    <>
      <div className="flow">
        <Tag>
          {a.submitted
            ? "已收到提交记录"
            : drafts.length
              ? drafts[0].rev === a.rev
                ? "已有本机草稿"
                : "要求变更，请重新自查"
              : "尚无本机草稿"}
        </Tag>
        {data.live && (
          <Button
            size="small"
            loading={checking}
            onClick={async () => {
              check(true);
              try {
                const r = await api("receipt", { id: a.id });
                report({
                  id: a.id,
                  text: r.at
                    ? "Canvas 已收到 · " +
                      new Date(r.at).toLocaleString() +
                      (r.late ? "（迟交）" : "")
                    : "Canvas 未返回提交时间，请核对原页面",
                });
              } catch (cause) {
                const e = cause instanceof Error ? cause : Error(String(cause));
                report({ id: a.id, text: e.message });
              } finally {
                check(false);
              }
            }}
          >
            核实提交状态
          </Button>
        )}
      </div>
      {receipt?.id === a.id && <p role="status">{receipt.text}</p>}
      {videos.map((v) => (
        <div className="flow" key={v.id}>
          {v.name}
          <PlayLesson lesson={v} />
        </div>
      ))}
      {changes && (
        <Alert
          message={changes.summary}
          type="info"
          description={
            changes.before && (
              <details>
                <summary>查看原说明</summary>
                {changes.before}
              </details>
            )
          }
        />
      )}
      {!!a.rubric?.length && (
        <details className="rule">
          <summary>评分标准 · {a.rubric.length} 项</summary>
          {a.rubric.map((r, i) => (
            <p key={i}>
              <b>
                {r.name} · {r.points} 分
              </b>
              <br />
              {r.detail}
            </p>
          ))}
        </details>
      )}
      {(a.attempts != null || (a.allowed ?? 0) > 0) && (
        <small>
          已提交 {a.attempts ?? 0} 次
          {(a.allowed ?? 0) > 0 ? " / 共 " + a.allowed + " 次" : ""}
        </small>
      )}
      {a.submittedFiles?.map((f) => (
        <p key={f.id}>已提交 · {f.name}</p>
      ))}
      {grade?.kind === "g" && (
        <details className="rule">
          <summary>成绩与反馈</summary>
          {grade.body}
        </details>
      )}
      {!!related.length && (
        <details className="rule">
          <summary>相关课件和公告</summary>
          {related.map(({ x }) => (
            <Button
              type="link"
              key={x.id}
              onClick={() => (x.kind === "n" ? jump(x.id) : previewFile(x.id))}
            >
              {x.name}
            </Button>
          ))}
        </details>
      )}
      <Button type="link" onClick={() => pin(a.id)}>
        固定到学习标签
      </Button>
    </>
  );
}
export function Drafts({
  a,
  data,
  latest,
}: {
  a: Assignment;
  data: Snapshot;
  latest?: Draft | null;
}) {
  const versions = [...(data.draftHistory?.[a.id] || [])];
  if (
    latest?.id === a.id &&
    !versions.some((v) => v.version === latest.version)
  )
    versions.unshift(latest);
  return versions.length ? (
    <details className="rule">
      <summary>本机草稿 · {versions.length} 版</summary>
      {versions.map((v, i) => (
        <div key={v.version} className="resource">
          <span>
            第 {versions.length - i} 版 · {v.name}
            <small>
              {v.at ? new Date(v.at).toLocaleString() : "刚刚"}
              {v.rev !== a.rev ? " · 要求已更新，请重新自查" : ""}
            </small>
          </span>
          <a
            download
            href={"/drafts/" + encodeURIComponent(a.id) + "/" + v.version}
          >
            保存副本
          </a>
        </div>
      ))}
    </details>
  ) : null;
}
export function Revision({ course, rows }: { course: string; rows: Item[] }) {
  const [open, show] = useState(false);
  const key = "review.progress." + course;
  const [done, set] = useState(() => read<string[]>(key));
  const [filter, choose] = useState("全部");
  const files = rows.filter((x) => x.kind === "f");
  const selected = files.filter(
    (x) => filter === "全部" || !done.includes(x.rev || x.id),
  );
  const notices = rows.filter(
    (x) =>
      x.kind === "n" &&
      /考试|期末|考核|开卷|闭卷|exam/i.test(x.name + " " + x.body),
  );
  function download() {
    const md = [
      "# " + course + " · 复习清单",
      "",
      ...files.map(
        (x) =>
          "- [" + (done.includes(x.rev || x.id) ? "x" : " ") + "] " + x.name,
      ),
      "",
      "## 考试相关公告",
      ...notices.map((x) => "### " + x.name + "\n" + x.body),
    ].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    link.download = course + "-复习清单.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <>
      <Button type="primary" onClick={() => show(true)}>
        期末复习
      </Button>
      <Modal
        title={course + " · 期末复习"}
        open={open}
        footer={null}
        onCancel={() => show(false)}
      >
        <div className="stack">
          <Button
            onClick={() => {
              show(false);
              review(course);
            }}
          >
            生成复习提纲
          </Button>
          <ReviewPlan
            course={course}
            done={done}
            files={files}
            close={() => show(false)}
          />
          <Cards course={course} files={files} close={() => show(false)} />
          <details>
            <summary>考试相关公告 · {notices.length}</summary>
            {notices.map((n) => (
              <Button
                key={n.id}
                type="link"
                onClick={() => {
                  show(false);
                  jump(n.id);
                }}
              >
                {n.name}
              </Button>
            ))}
          </details>
          <div className="flow">
            <Select
              value={filter}
              onChange={choose}
              options={["全部", "未复习"].map((value) => ({
                value,
                label: value,
              }))}
            />
            <span>
              已复习 {files.filter((x) => done.includes(x.rev || x.id)).length}{" "}
              / {files.length}
            </span>
            <Button onClick={download}>导出 Markdown</Button>
          </div>
          <div style={{ maxHeight: "45vh", overflowY: "auto" }}>
            {selected.map((x) => (
              <div className="resource" key={x.id}>
                <Checkbox
                  aria-label={"已复习 " + x.name}
                  checked={done.includes(x.rev || x.id)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...done, x.rev || x.id]
                      : done.filter((k) => k !== (x.rev || x.id));
                    write(key, next);
                    set(next);
                  }}
                />
                <span>
                  <Button
                    type="link"
                    onClick={() => {
                      show(false);
                      previewFile(x.id);
                    }}
                  >
                    {x.name}
                  </Button>
                  <small>{x.folder || x.module || x.category}</small>
                </span>
              </div>
            ))}
            {!selected.length && <Empty description="没有待显示的资料" />}
          </div>
          <Button
            disabled={!selected.length}
            type="primary"
            onClick={() => {
              show(false);
              dock(
                selected.slice(0, 12).map((x) => x.id),
                "请给出带出处的知识点、公式清单和分章节自测题，答案另列。不要推测考试范围。",
              );
            }}
          >
            用前 {Math.min(selected.length, 12)} 份资料出自测题
          </Button>
        </div>
      </Modal>
    </>
  );
}
