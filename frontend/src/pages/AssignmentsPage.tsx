import { WorkContext, Drafts } from "../features/StudyUpdates";
import {
  typeset,
  study,
  show,
  dock,
  previewFile,
  rules,
  prepare,
} from "../features/workspace";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  Empty,
  Input,
  Select,
  Segmented,
  Upload,
  Alert,
  Tag,
} from "antd";
import { UploadCloud, ArrowLeft } from "lucide-react";
import DOMPurify from "dompurify";
import type { Assignment } from "../types/canvas";
import { date, Due, useData } from "./shared";
import { set, useAppStore } from "../stores/useAppStore";
import { api } from "../api/endpoints";
import FileTypeIcon from "../components/common/FileTypeIcon";
type Result = Awaited<ReturnType<typeof api<"check">>>;
function Description({ a }: { a: Assignment }) {
  const ref = useRef<HTMLDivElement>(null),
    [more, toggle] = useState(false),
    [long, measure] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current!;
    typeset(node);
    const observer = new ResizeObserver(() => measure(node.scrollHeight > 321));
    observer.observe(node);
    return () => observer.disconnect();
  }, [a]);
  return (
    <>
      <div
        id="assignmentText"
        ref={ref}
        style={{ maxHeight: more ? "none" : 320 }}
        className="prose"
        {...(a.rich
          ? { dangerouslySetInnerHTML: { __html: DOMPurify.sanitize(a.rich) } }
          : {
              children: (a.body || "老师暂未填写说明。")
                .split(/；|\n/)
                .map((line, i) => <div key={i}>{line}</div>),
            })}
      />
      {long && (
        <Button type="link" onClick={() => toggle(!more)}>
          {more ? "收起说明" : "展开全部说明"}
        </Button>
      )}
    </>
  );
}
export default function AssignmentsPage() {
  const data = useData(),
    selection = useAppStore((s) => s.selection);
  const all = Object.values(data.items).filter(
    (x): x is Assignment => x.kind === "a",
  );
  const [filter, change] = useState(
      all.some((a) => a.id === selection && a.submitted) ? "done" : "open",
    ),
    [course, limit] = useState(""),
    [q, type] = useState(""),
    [mobile, detail] = useState(!!selection);
  const target = useAppStore((s) => s.checkTarget);
  const [error, fail] = useState(""),
    [extracting, extract] = useState(false);
  function go(id: string) {
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }
  const [busy, wait] = useState(false),
    [result, report] = useState<Result>();
  const order = (a: Assignment) =>
    a.submitted ? 3 : !a.due ? 1 : Date.parse(a.due) < Date.now() ? 2 : 0;
  const rows = all
    .filter(
      (a) =>
        (filter === "all" || (filter === "done") === !!a.submitted) &&
        (!course || course === a.course) &&
        (a.course + a.name).toLowerCase().includes(q.toLowerCase()),
    )
    .sort(
      (a, b) =>
        order(a) - order(b) ||
        Date.parse(a.due || "2099") - Date.parse(b.due || "2099"),
    );
  const a = rows.find((x) => x.id === selection) || rows[0];
  useEffect(() => {
    if (selection && !rows.some((x) => x.id === selection)) {
      change("all");
      type("");
      limit("");
    }
  }, [selection]);
  useEffect(() => {
    fail("");
    if (a) {
      study.select(a.id);
      if (target === a.id) {
        detail(true);
        set({ checkTarget: undefined });
        requestAnimationFrame(() => go("selfCheck"));
      } else if (window.scrollY > 0) window.scrollTo(0, 0);
    }
  }, [a?.id]);
  function reset() {
    set({ selection: undefined });
    detail(false);
  }
  async function analyze() {
    const x = await api("analyze", { id: a.id });
    Object.assign(a, x);
    if (useAppStore.getState().tab === 0) show(0);
  }
  async function check(file: File) {
    wait(true);
    fail("");
    report(undefined);
    try {
      if (a.pending) await analyze();
      const form = new FormData();
      form.append("id", a.id);
      form.append("file", file);
      const r = await api("check", form);
      report(r);
      requestAnimationFrame(() =>
        document.getElementById("checks")?.scrollIntoView({ block: "nearest" }),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const counts = all.filter((x) => x.submitted).length;
  return (
    <div className={"workLayout " + (mobile ? "detailOpen" : "")}>
      <div className="workList">
        <Segmented
          block
          data-testid="work-state"
          options={[
            { value: "open", label: "未提交 " + (all.length - counts) },
            { value: "done", label: "已提交 " + counts },
            { value: "all", label: "全部 " + all.length },
          ]}
          value={filter}
          onChange={(v) => {
            reset();
            change(v);
          }}
        />
        <Select
          allowClear
          data-testid="work-course"
          style={{ width: "100%" }}
          value={course || undefined}
          options={[...new Set(all.map((x) => x.course))].map((value) => ({
            value,
            label: value,
          }))}
          placeholder="全部课程"
          onChange={(v) => {
            reset();
            limit(v || "");
          }}
        />
        <Input
          allowClear
          placeholder="搜索作业或课程"
          data-testid="work-search"
          value={q}
          onChange={(e) => {
            reset();
            type(e.target.value);
          }}
        />
        {rows.map((x) => (
          <button
            key={x.id}
            className="workItem"
            data-testid={"work-" + x.id}
            aria-pressed={a?.id === x.id}
            onClick={() => {
              set({ selection: x.id });
              detail(true);
            }}
          >
            <small>{x.course}</small>
            <b>{x.name}</b>
            <div className="flow between">
              <small>{date(x.due)}</small>
              <Due x={x} />
            </div>
          </button>
        ))}
        {!rows.length && <Empty description="没有匹配的作业" />}
      </div>
      {a ? (
        <div id="detail" key={a.id} className="sheet workDetail">
          <Button
            className="backList"
            icon={<ArrowLeft />}
            onClick={() => detail(false)}
          >
            作业列表
          </Button>
          <div className="flow between">
            <Tag>{a.course}</Tag>
            {a.url && /^https:\/\//.test(a.url) && (
              <a href={a.url} target="_blank" rel="noreferrer">
                查看 Canvas 原文 ↗
              </a>
            )}
          </div>
          <h1>{a.name}</h1>
          <div className="flow">
            <Due x={a} />
            {date(a.due)} {a.due ? "截止" : ""}
            {typeof a.submitted === "string" &&
              " · 提交于 " + date(a.submitted)}{" "}
            {a.extensions?.join(" / ")}
          </div>
          {a.deadline && Date.parse(a.deadline) !== Date.parse(a.due || "") && (
            <Alert
              type="warning"
              message={"说明中另有日期：" + a.deadline + "，请核对截止时间"}
            />
          )}
          <div className="flow workTools">
            <Button type="primary" onClick={() => go("selfCheck")}>
              草稿自查
            </Button>
            <Button onClick={() => go("requirements")}>
              提交要求{a.rules?.length ? " · " + a.rules.length : ""}
            </Button>
            <Button
              onClick={() => {
                set({ fileQuery: { course: a.course, q: a.name } });
                study.route(2);
              }}
            >
              找相关课件
            </Button>
            <Button
              onClick={() =>
                dock([a.id, ...a.attachments.filter((id) => data.items[id])])
              }
            >
              结合附件问 AI
            </Button>
          </div>
          <h3>作业说明</h3>
          <Description a={a} />
          <div className="flow">
            {a.attachments.map(
              (id) =>
                data.items[id] && (
                  <Button
                    key={id}
                    icon={<FileTypeIcon name={data.items[id].name} />}
                    onClick={() => previewFile(id)}
                  >
                    {data.items[id].name}
                  </Button>
                ),
            )}
          </div>
          <WorkContext a={a} data={data} />
          <div id="requirements" className="flow between workHeading">
            <h3>提交要求</h3>
            <div className="flow">
              <Button
                style={{ color: "var(--accent)" }}
                loading={extracting}
                disabled={busy}
                onClick={async () => {
                  extract(true);
                  fail("");
                  try {
                    await analyze();
                  } catch (e) {
                    fail((e as Error).message);
                  } finally {
                    extract(false);
                  }
                }}
              >
                {a.pending ? "提取要求" : "重新提取"}
              </Button>
              <Button
                onClick={() => {
                  study.select(a.id);
                  rules();
                }}
              >
                编辑本地规则
              </Button>
            </div>
          </div>
          {error && <Alert type="error" message={error} />}
          {!a.rules?.length && (
            <small>
              {a.pending
                ? "点击提取要求，整理老师说明中的格式、命名和篇幅限制。"
                : "未发现明确要求，请以老师的说明为准。"}
            </small>
          )}
          <div className="ruleGrid">
            {a.rules?.map(([key, value, source], i) => (
              <details className="rule" key={i}>
                <summary>
                  <strong>{key}</strong>{" "}
                  {key === "命名" ? value.replaceAll("[.]", ".") : value}
                </summary>
                {source}
              </details>
            ))}
          </div>
          {(a.error || !!a.missing?.length) && (
            <Alert
              type="warning"
              message={a.error || "部分附件未能解析，请核对原件"}
            />
          )}
          <div id="selfCheck" className="flow between workHeading">
            <h3>草稿自查</h3>
            <Button type="text" onClick={() => go("detail")}>
              返回说明 ↑
            </Button>
          </div>
          <Drafts a={a} data={data} latest={result?.draft} />
          <Upload.Dragger
            id="upload"
            data-testid="draft-upload"
            disabled={busy || extracting}
            beforeUpload={(f) => {
              void check(f);
              return false;
            }}
            showUploadList={false}
            maxCount={1}
          >
            <UploadCloud />
            <b>{busy ? "正在核对…" : " 选择草稿或拖放到这里"}</b>
            <small>
              只检查，不提交到 Canvas。
              {data.model !== "本地规则" ? "草稿片段可能发送给所选模型。" : ""}
            </small>
          </Upload.Dragger>
          {!data.live && (
            <div className="flow">
              示例草稿
              {["命名错误", "缺少章节", "完整版本"].map((name, i) => (
                <a key={i} href={"/sample/" + i}>
                  {name}
                </a>
              ))}
            </div>
          )}
          {result?.draft.id === a.id && (
            <div id="checks">
              <h3>{result.draft.name}</h3>
              {result.error}
              {result.results.map(([key, s, reason], i) => (
                <details className="rule" key={i}>
                  <summary>
                    <Tag
                      color={
                        s === "通过"
                          ? "success"
                          : s === "未通过"
                            ? "error"
                            : "warning"
                      }
                    >
                      {s === "通过" ? "✓ " : s === "未通过" ? "× " : "? "}
                      {s}
                    </Tag>
                    {key}
                  </summary>
                  <p>{reason}</p>
                  {result.advice?.[i]}
                </details>
              ))}
              <details>
                <summary>查看草稿原文</summary>
                {result.parts.map(([l, t], i) => (
                  <p key={i}>
                    {l} {t}
                  </p>
                ))}
              </details>
              <div className="flow filterRow">
                <Button
                  type="primary"
                  data-testid="preview-submission"
                  onClick={() =>
                    prepare("submit", [a.id], { version: result.draft.version })
                  }
                >
                  预览提交
                </Button>
                {!data.canSubmit && <small>仅可预览，真实提交已关闭</small>}
              </div>
            </div>
          )}
        </div>
      ) : (
        <Empty description="暂无作业" />
      )}
    </div>
  );
}
