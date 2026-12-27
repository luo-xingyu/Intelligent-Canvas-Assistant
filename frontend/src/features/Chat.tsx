import type { MessageRow } from "./workspace";
import type { Outputs } from "../api/endpoints";
import type { TextAreaRef } from "antd/es/input/TextArea";
import { Due, date } from "../pages/shared";
import { resourceLabel } from "./resourceLabel";
import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { Button, Input, Select, Spin, Tag } from "antd";
import {
  items,
  previewFile,
  jump,
  data,
  fmt,
  ask,
  read,
  write,
  excerpt,
  useMessages,
  editMessage,
  checkHere,
  inlineCheck,
  submitDraft,
  expandSearch,
  select,
} from "./workspace";
const Markdown = lazy(() => import("../components/common/RichContent"));
function Answer({ text, refs }: { text: string; refs?: MessageRow["refs"] }) {
  return (
    <Suspense fallback={text}>
      <Markdown
        text={text}
        onReference={(i) => {
          const v = refs?.[i - 1];
          if (v) excerpt(v.id, v.location, v.text, true);
        }}
      />
    </Suspense>
  );
}
function Requirement({ id }: { id: string }) {
  const a = items[id];
  if (!a || a.kind !== "a") return null;
  return (
    <>
      <strong>{a.name}</strong>
      {a.rules?.map(([label, value, source], i) => (
        <div className="requirement" key={i}>
          <Tag>{label}</Tag>
          {value}
          <small>{source}</small>
        </div>
      ))}
      {!a.rules?.length && <p>未提取到明确条件，请核对说明。</p>}
      {!!a.missing?.length && (
        <p className="bad">部分附件未解析，请查看原件。</p>
      )}
      {a.attachments.map(
        (k) =>
          items[k] && (
            <Button key={k} onClick={() => previewFile(k)}>
              {items[k].name}
            </Button>
          ),
      )}
      <div className="flow">
        <Button onClick={() => inlineCheck(id)}>自查这份作业的草稿</Button>
        <Button onClick={() => select(id)}>查看完整要求</Button>
      </div>
    </>
  );
}
function Message({ row: r }: { row: MessageRow }) {
  return (
    <div
      className={
        "bubble" + (r.archived ? " archived" : "") + (r.mine ? " mine" : "")
      }
      role={r.error ? "alert" : undefined}
    >
      {r.markdown ? (
        <Answer text={r.text} refs={r.refs} />
      ) : r.requirement ? (
        <Requirement id={r.requirement} />
      ) : r.ids ? (
        <>
          {r.message}
          {!data.live && !!r.hits?.length && (
            <small>演示模式使用示例课程资料。展开片段可核对原文。</small>
          )}
        </>
      ) : (
        r.text
      )}
      {r.ids?.map((id, i) => {
        const x = items[id];
        if (!x) return null;
        return (
          <div
            key={id}
            className={x.kind === "f" ? "line fileCitation" : "line"}
          >
            <strong>
              {i + 1}. {x.name} · {resourceLabel(x)}
            </strong>
            {(x.kind === "a" || x.body) && (
              <p>
                {x.kind === "a" ? (
                  <>
                    <Due x={x} /> {date(x.due)}
                    {x.due ? " 截止" : ""}
                  </>
                ) : (
                  x.body
                )}
              </p>
            )}
            <Button onClick={() => jump(id)}>
              {x.kind === "f" ? "预览" : "查看原文"}
            </Button>
            {r.hits
              ?.filter((h) => h[0] === id)
              .map(([, loc, text, , summary], j) => (
                <details key={j}>
                  <summary>
                    {[loc, summary].filter(Boolean).join(" · ")}
                  </summary>
                  <p>{text}</p>
                  <Button onClick={() => excerpt(id, loc, text)}>
                    定位片段
                  </Button>
                </details>
              ))}
          </div>
        );
      })}
      {r.refs?.map((v, i) => (
        <details key={i}>
          <summary>
            〔{i + 1}〕
            {[
              items[v.id]?.name,
              items[v.id] && resourceLabel(items[v.id]),
              v.location,
            ]
              .filter(Boolean)
              .join(" · ")}
          </summary>
          <p>{v.text}</p>
          <Button onClick={() => excerpt(v.id, v.location, v.text)}>
            定位原文
          </Button>
        </details>
      ))}
    </div>
  );
}
function Draft({
  id,
  result,
  busy,
}: {
  id: string;
  result?: Outputs["check"] | null;
  busy: boolean;
}) {
  const a = items[id];
  if (!a || a.kind !== "a") return null;
  return (
    <div className="review-card">
      <small>
        {a.course} · 截止 {fmt(a.due)}
      </small>
      <h3>{a.name}</h3>
      <Button onClick={() => select(id)}>查看完整要求</Button>
      <p>
        选择草稿自查，不会提交到 Canvas。
        {data.model !== "本地规则" && "草稿文字可能发送给已配置的模型。"}
      </p>
      <Button
        disabled={busy}
        onClick={() => document.getElementById("upload")?.click()}
      >
        选择自查文件
      </Button>
      <input
        hidden
        id="upload"
        type="file"
        disabled={busy}
        onChange={(e) => {
          checkHere(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {result?.draft?.id === id && (
        <div id="checks">
          <h3>{result.draft.name}</h3>
          {result.error}
          {result.results.map(([k, s, e], i) => (
            <div className="line" key={i}>
              <Tag color={s === "通过" ? "success" : "warning"}>{s}</Tag>
              {k}
              <small>
                {e} {result.advice?.[i]}
              </small>
            </div>
          ))}
          <details>
            <summary>查看草稿原文</summary>
            {result.parts.map(([l, t], i) => (
              <p key={i}>
                {l} {t}
              </p>
            ))}
          </details>
          <Button type="primary" onClick={submitDraft}>
            预览提交
          </Button>
        </div>
      )}
    </div>
  );
}
export function Chat() {
  const {
      rows,
      draft,
      active,
      context,
      inlineId,
      checked,
      retryChat,
      expansion,
    } = useMessages(),
    log = useRef<HTMLDivElement>(null),
    input = useRef<TextAreaRef>(null);
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    const question = Array.from(el.querySelectorAll<HTMLElement>(".mine")).at(
      -1,
    );
    if (question) {
      const offset =
        question.getBoundingClientRect().top - el.getBoundingClientRect().top;
      if (offset < 0 && offset > -question.offsetHeight)
        el.scrollTop += offset - 8;
    }
  }, [rows.length, active?.partial, inlineId]);
  useEffect(() => {
    if (!active) input.current?.focus({ preventScroll: true });
  }, [!!active]);
  const [extend, changeMode] = useState(() => read("extend", false));
  const [refs, pick] = useState<string[]>([]),
    [choosing, choose] = useState(false);
  useEffect(() => {
    if (!rows.length) pick([]);
  }, [rows.length]);
  const submit = () => ask(draft, refs);
  const prompts = [
    "未来三天未提交的作业",
    "未交作业及提交要求",
    "查看最新公告",
    "哪些课件讲过梯度下降",
  ];
  return (
    <div className="sheet chatPanel">
      <div ref={log} id="history" role="log">
        {!rows.length && !active && (
          <div className="welcomeChat">
            <h2>想先看看哪门课？</h2>
            <p>可以直接问截止时间，也可以引用课件，找出答案对应的原文。</p>
            <div className="flow">
              {prompts.map((t) => (
                <Button key={t} onClick={() => ask(t)}>
                  {t}
                </Button>
              ))}
            </div>
          </div>
        )}
        {rows.map((row, i) => (
          <Message key={i} row={row} />
        ))}
        {inlineId && <Draft id={inlineId} result={checked} busy={!!active} />}
        {active && (
          <>
            <div id="stream">
              {active.partial && <Answer text={active.partial} />}
            </div>
            <div className="flow" role="status">
              <Spin size="small" />
              <span id="phase">{active.phase}</span> · {active.seconds || 0} 秒{" "}
              <Button onClick={() => active.controller.abort()}>
                停止等待
              </Button>
            </div>
          </>
        )}
        {!active && retryChat && (
          <button onClick={() => retryChat()}>重试</button>
        )}
        {!active && expansion && (
          <Button onClick={expandSearch}>
            检索其余 {expansion.remaining?.length} 份资料
          </Button>
        )}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {(choosing || refs.length > 0) && (
          <Select
            mode="multiple"
            autoFocus
            defaultOpen
            disabled={!!active}
            maxCount={12}
            style={{ width: "100%" }}
            data-testid="chat-references"
            placeholder="选择课件、公告或作业"
            optionFilterProp="label"
            value={refs}
            onChange={pick}
            onBlur={() => choose(false)}
            options={Object.values(items).map((x) => ({
              label: [x.name, resourceLabel(x)].filter(Boolean).join(" · "),
              value: x.id,
            }))}
          />
        )}
        <Input.TextArea
          id="input"
          ref={input}
          value={draft}
          data-testid="chat-input"
          placeholder="输入问题，Shift + Enter 换行"
          rows={2}
          onChange={(e) => editMessage(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (!active) submit();
            }
          }}
        />
        <div className="flow">
          <Button
            type="text"
            disabled={!!active}
            onClick={() => choose(!choosing)}
          >
            @ 引用资料
          </Button>
          <Select
            size="small"
            variant="borderless"
            aria-label="资料回答范围"
            popupMatchSelectWidth={false}
            disabled={!!active}
            value={extend ? "课程 + 拓展" : "仅课程资料"}
            options={["仅课程资料", "课程 + 拓展"].map((value) => ({
              value,
              label: value,
            }))}
            onChange={(v) => {
              write("extend", v === "课程 + 拓展");
              changeMode(v === "课程 + 拓展");
            }}
          />
          <Button
            type="primary"
            data-testid="chat-send"
            htmlType="submit"
            className="primary"
            disabled={!!active}
          >
            {active ? "处理中…" : "发送 ↑"}
          </Button>
        </div>
      </form>
    </div>
  );
}
