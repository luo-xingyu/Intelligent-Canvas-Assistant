import type { ReadingProps } from "./PageLayer";
import type { Outputs } from "../api/endpoints";
import { PageClips } from "./LectureLinks";
import { layer, AnnotationList } from "./PageLayer";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { Alert, Button, Input, Segmented, Select, Checkbox } from "antd";
import { api } from "../api/endpoints";
import { useAppStore } from "../stores/useAppStore";
import { read, write, tell, previewFile } from "./workspace";
const Rich = lazy(() => import("../components/common/RichContent"));
export default function ReadingPane({
  file,
  page,
  turn,
  selection,
  clear,
}: ReadingProps) {
  const [tab, mode] = useState("问答"),
    [q, type] = useState(""),
    [answer, result] = useState<
      Outputs["tutor"] & { prompt: string; page: number }
    >(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [draft, changeDraft] = useState(() => read(file.id + ".noteDraft", "")),
    [book, set] = useState<Outputs["notebook"]>(),
    [excerpt, show] = useState<Outputs["pageText"]>(),
    [saving, save] = useState(false);
  function edit(value: string) {
    changeDraft(value);
    write(file.id + ".noteDraft", value);
  }
  const pdf = /\.pdf$/i.test(file.name);
  const [scope, choose] = useState(pdf ? "本页" : "这份资料");
  const data = useAppStore((s) => s.snapshot);
  const ctrl = useRef<AbortController>();
  const [marks, bookmark] = useState(() =>
    read<number[]>(file.id + ".bookmarks"),
  );
  useEffect(() => () => ctrl.current?.abort(), []);
  useEffect(() => {
    if (tab !== "笔记") return;
    const c = new AbortController();
    api("notebook", { id: file.id }, c.signal)
      .then(set)
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [file.id, tab]);
  useEffect(() => {
    if (!pdf) return;
    const c = new AbortController();
    show(undefined);
    api("pageText", { id: file.id, page }, c.signal)
      .then((r) => {
        show(r);
        layer.setState({
          id: file.id,
          page: r.page,
          lines: r.lines || [],
          rects: [],
          marks: read(file.id + ".highlights"),
        });
        if (r.page !== page) turn(r.page);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [file.id, page, pdf]);
  async function append(text: string, sourcePage = page) {
    if (!text.trim()) return;
    save(true);
    fail("");
    try {
      const r = await api("notebook", {
        id: file.id,
        page: sourcePage,
        text,
        op: "append",
        confirm: true,
      });
      set(r);
      if (text === draft && read(file.id + ".noteDraft", "") === draft)
        edit("");
      tell("已追加到 Markdown 笔记");
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      fail(e.message);
    } finally {
      save(false);
    }
  }
  async function ask(prompt: string) {
    if (busy) {
      ctrl.current?.abort();
      return;
    }
    const text = selection || (scope === "本页" ? excerpt?.text : "");
    if (!text && scope === "本页")
      return fail("这一页没有可提取的文字，请改选「这份资料」。");
    const ids =
      scope === "本页"
        ? []
        : [
            file.id,
            ...(scope === "本课"
              ? Object.values(data?.items ?? {})
                  .filter(
                    (x) =>
                      x.course === file.course &&
                      x.kind === "f" &&
                      x.id !== file.id,
                  )
                  .slice(0, 11)
                  .map((x) => x.id)
              : []),
          ];
    wait(true);
    fail("");
    result(undefined);
    const c = new AbortController();
    ctrl.current = c;
    try {
      const r = await api(
        "tutor",
        {
          q: prompt,
          ids,
          selection: text?.slice(0, 4500) || "",
          extend: read("extend", false),
        },
        c.signal,
      );
      result({ ...r, prompt, page });
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      if (!c.signal.aborted) fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <aside className="readingPane stack" data-testid="reading-pane">
      <Segmented
        block
        options={["问答", "笔记", "书签", ...(pdf ? ["批注"] : [])]}
        value={tab}
        onChange={(v) => {
          mode(v);
          fail("");
        }}
      />
      {error && (
        <Alert
          type="warning"
          message={error}
          closable
          onClose={() => fail("")}
        />
      )}
      {pdf && (
        <div className="flow">
          <Button disabled={page <= 1} onClick={() => turn(page - 1)}>
            上一页
          </Button>
          <span>
            {page} / {excerpt?.count || "…"}
          </span>
          <Button
            disabled={!excerpt || page >= excerpt.count}
            onClick={() => turn(page + 1)}
          >
            下一页
          </Button>
        </div>
      )}
      {pdf && <PageClips file={file} page={page} />}
      {excerpt?.text && (
        <details>
          <summary>本页文字 · 可选中摘录</summary>
          <p
            style={{
              whiteSpace: "pre-wrap",
              maxHeight: 220,
              overflowY: "auto",
            }}
          >
            {excerpt.text}
          </p>
        </details>
      )}
      {tab === "批注" && (
        <AnnotationList {...{ file, turn, page, selection, clear, append }} />
      )}
      {selection && (
        <div>
          <blockquote>{selection.slice(0, 200)}</blockquote>
          {pdf && tab !== "批注" && (
            <Button onClick={() => mode("批注")}>高亮与批注</Button>
          )}
          <Button
            type="link"
            onClick={() => {
              edit(draft + "\n> " + selection.replaceAll("\n", "\n> "));
              mode("笔记");
              clear();
            }}
          >
            摘到笔记
          </Button>
          <Button type="text" onClick={clear}>
            清除选区
          </Button>
        </div>
      )}
      {tab === "问答" && (
        <>
          <Select
            aria-label="提问范围"
            value={scope}
            onChange={choose}
            options={[...(pdf ? ["本页"] : []), "这份资料", "本课"].map(
              (value) => ({
                value,
                label: value === "本课" ? "本课（最多 12 份）" : value,
              }),
            )}
          />
          <Input.TextArea
            rows={3}
            value={q}
            onChange={(e) => type(e.target.value)}
            placeholder="这里为什么要这样计算？"
          />
          <div className="flow">
            <Button
              type="primary"
              disabled={!busy && !q.trim()}
              onClick={() => ask(q)}
            >
              {busy ? "停止" : "发送"}
            </Button>
            {["解释", "翻译", "总结"].map((x) => (
              <Button
                key={x}
                disabled={busy}
                size="small"
                onClick={() =>
                  ask("请" + x + (selection ? "选中文字" : "当前资料"))
                }
              >
                {x}
              </Button>
            ))}
          </div>
          {busy && <span role="status">正在阅读资料并思考…</span>}
          {answer && (
            <>
              <small>
                {answer.prompt} · 第 {answer.page} 页
              </small>
              <Suspense fallback={answer.answer}>
                <Rich
                  text={answer.answer}
                  onReference={(i) => {
                    const r = answer.refs[i - 1];
                    if (r?.id)
                      previewFile(
                        r.id,
                        Number(r.location.match(/\d+/)?.[0] || answer.page),
                      );
                  }}
                />
              </Suspense>
              {answer.refs.map((r, i) => (
                <details key={i}>
                  <summary>
                    {r.id ? r.name + " · " + r.location : "本次引用"}
                  </summary>
                  {r.text}
                  {r.id && (
                    <Button
                      type="link"
                      onClick={() =>
                        previewFile(
                          r.id,
                          Number(r.location.match(/\d+/)?.[0] || 1),
                        )
                      }
                    >
                      回到来源
                    </Button>
                  )}
                </details>
              ))}
              <Button
                onClick={() => {
                  edit(
                    draft +
                      "\n### " +
                      answer.prompt +
                      "（第 " +
                      answer.page +
                      " 页）\n" +
                      answer.answer,
                  );
                  mode("笔记");
                }}
              >
                加入笔记草稿
              </Button>
            </>
          )}
        </>
      )}
      {tab === "笔记" && (
        <>
          <Input.TextArea
            placeholder="记录重点，支持 Markdown"
            rows={5}
            value={draft}
            onChange={(e) => edit(e.target.value)}
          />
          <Button
            type="primary"
            disabled={!draft.trim()}
            loading={saving}
            onClick={() => append(draft)}
          >
            追加到笔记
          </Button>
          <Button
            type="link"
            onClick={() =>
              edit(
                draft +
                  "\n## " +
                  file.name +
                  " · 第 " +
                  page +
                  " 页\n[[ " +
                  file.course +
                  " ]]\n\n### 核心概念\n\n### 疑问\n\n" +
                  (file.url ? "[Canvas 原件](" + file.url + ")" : ""),
              )
            }
          >
            插入课堂笔记模板
          </Button>
          {book && (
            <>
              <small style={{ overflowWrap: "anywhere" }}>
                笔记 / {file.course} / {file.name}
              </small>
              <Button
                size="small"
                onClick={() =>
                  api("notebook", { id: file.id, op: "open" }).catch((e) =>
                    tell(e.message),
                  )
                }
              >
                打开笔记文件夹
              </Button>
              <Suspense fallback={book.text}>
                <Rich text={book.text} />
              </Suspense>
            </>
          )}
        </>
      )}
      {tab === "书签" && (
        <>
          <Checkbox
            checked={marks.includes(page)}
            onChange={(e) => {
              write(
                file.id + ".bookmarks",
                e.target.checked
                  ? [...marks, page]
                  : marks.filter((x) => x !== page),
              );
              bookmark(read<number[]>(file.id + ".bookmarks"));
            }}
          >
            收藏第 {page} 页
          </Checkbox>
          {marks.map((x) => (
            <Button key={x} onClick={() => turn(x)}>
              第 {x} 页
            </Button>
          ))}
        </>
      )}
    </aside>
  );
}
