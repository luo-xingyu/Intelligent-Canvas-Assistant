import { study, ask, tell, sessions } from "../../features/workspace";
import { Drawer, Select, Button, Input, Space, Checkbox } from "antd";
import { useState, useRef } from "react";
import { useAppStore } from "../../stores/useAppStore";
import { useMentorStore } from "../../stores/useMentorStore";
import { api } from "../../api/endpoints";
import ReviewPlanModal from "./ReviewPlanModal";
import { lazy, Suspense } from "react";
const RichContent = lazy(() => import("../common/RichContent"));
const change = useMentorStore.setState;
export default function MentorDrawer() {
  const data = useAppStore((s) => s.snapshot),
    { open, ids, draft, provider, selection } = useMentorStore();
  const [plan, schedule] = useState(false),
    [busy, wait] = useState(false),
    [consent, allow] = useState(false);
  const [result, answer] = useState<{
    answer: string;
    refs: { name: string; location: string; text: string }[];
  }>();
  const controller = useRef<AbortController>();
  function close() {
    controller.current?.abort();
    change({ open: false });
    allow(false);
    answer(undefined);
  }
  if (!data) return null;
  const codex = provider === "codex";
  async function send() {
    const q = draft.trim();
    if (busy) {
      controller.current?.abort();
      return;
    }
    if (!q || (codex && !consent)) return;
    if (!codex && !ids.length && !selection) {
      close();
      change({ draft: "" });
      study.route(3);
      ask(q);
      return;
    }
    const key = crypto.randomUUID(),
      active = new AbortController();
    controller.current = active;
    if (codex)
      active.signal.addEventListener(
        "abort",
        () => void api("codex", { op: "cancel", key }).catch(() => {}),
        { once: true },
      );
    wait(true);
    answer(undefined);
    try {
      const r = await api(
        "tutor",
        { q, ids, selection, key, provider, consent: codex },
        active.signal,
      );
      answer(r);
      study.history({ q, ids, answer: r.answer });
    } catch (e) {
      if (!active.signal.aborted) tell((e as Error).message);
    } finally {
      wait(false);
      controller.current = undefined;
    }
  }
  const context = ids
    .map((i) =>
      [data.items[i]?.name, data.items[i]?.body || data.items[i]?.module].join(
        "\n",
      ),
    )
    .join("\n");
  return (
    <Drawer
      open={open}
      title="随课问 AI"
      width={520}
      data-testid="mentor-drawer"
      onClose={close}
    >
      <Space direction="vertical" style={{ width: "100%" }} size="middle">
        <Select
          style={{ width: "100%" }}
          data-testid="references"
          mode="multiple"
          maxCount={12}
          optionFilterProp="label"
          placeholder="选择课程资料、公告或作业"
          value={ids}
          onChange={(ids) => {
            change({ ids });
            allow(false);
          }}
          options={Object.values(data.items).map((x) => ({
            value: x.id,
            label: x.name + " · " + x.course,
          }))}
        />
        <Select
          data-testid="provider"
          value={provider}
          onChange={(provider) => {
            change({ provider });
            allow(false);
          }}
          options={[
            { value: "default", label: data.model },
            { value: "codex", label: "Codex CLI" },
          ]}
        />
        {selection && (
          <details>
            <summary>选中文字 · {selection.length} 字</summary>
            {selection}
          </details>
        )}
        <div
          className="dropzone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={async (e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (!f || !/[.](txt|srt|md|csv|vtt|py)$/i.test(f.name))
              return tell("请拖入文本或字幕文件");
            change({
              selection: (await f.slice(0, 20000).text()).slice(0, 4500),
            });
            allow(false);
          }}
        >
          <Button
            onClick={() => document.getElementById("mentor-file")?.click()}
          >
            选择文本或字幕
          </Button>{" "}
          或拖入文件，最多引用 4500 字
          <input
            type="file"
            hidden
            id="mentor-file"
            aria-label="附加文本"
            data-testid="attachment"
            accept=".txt,.srt,.md,.csv,.vtt,.py"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                change({
                  selection: (await f.slice(0, 20000).text()).slice(0, 4500),
                });
                allow(false);
              }
            }}
          />
        </div>
        <Input.TextArea
          id="question"
          rows={4}
          placeholder="输入你的问题"
          data-testid="question"
          value={draft}
          onChange={(e) => change({ draft: e.target.value })}
        />
        {codex && (
          <Checkbox checked={consent} onChange={(e) => allow(e.target.checked)}>
            允许将本次问题和引用内容发送到 Codex CLI
          </Checkbox>
        )}
        <Space wrap>
          <Button
            type="primary"
            data-testid="send"
            disabled={!busy && (!draft.trim() || (codex && !consent))}
            onClick={send}
          >
            {busy ? "停止" : "发送"}
          </Button>
          <Button data-testid="review" onClick={() => schedule(true)}>
            安排复习
          </Button>
          <Button
            onClick={() => {
              close();
              sessions();
            }}
          >
            问答记录
          </Button>
          <Button
            onClick={() =>
              navigator.clipboard.writeText(
                [context, selection, draft].join("\n"),
              )
            }
          >
            复制问题与来源
          </Button>
        </Space>
        {busy && <span role="status">正在读取资料并思考…</span>}
        {result && (
          <>
            <Suspense fallback={result.answer}>
              <RichContent text={result.answer} />
            </Suspense>
            {result.refs.map((r, i) => (
              <details key={i}>
                <summary>
                  {r.name} · {r.location}
                </summary>
                {r.text}
              </details>
            ))}
          </>
        )}
      </Space>
      {plan && (
        <ReviewPlanModal
          ids={ids}
          close={() => {
            schedule(false);
            if (useAppStore.getState().tab === 8) close();
          }}
        />
      )}
    </Drawer>
  );
}
