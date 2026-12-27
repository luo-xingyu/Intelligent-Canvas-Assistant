import { study, ask, tell, sessions, excerpt } from "../../features/workspace";
import { Drawer, Select, Button, Input, Space } from "antd";
import { useState, useRef, useEffect } from "react";
import { useAppStore } from "../../stores/useAppStore";
import { useMentorStore } from "../../stores/useMentorStore";
import { useChatStore } from "../../stores/useChatStore";
import { api } from "../../api/endpoints";
import ReviewPlanModal from "./ReviewPlanModal";
import ModelPicker from "../common/ModelPicker";
import { lazy, Suspense } from "react";
const RichContent = lazy(() => import("../common/RichContent"));
const change = useMentorStore.setState;
export default function MentorDrawer() {
  const switching = useChatStore((s) => s.modelSwitching);
  const data = useAppStore((s) => s.snapshot),
    open = useAppStore((s) => s.drawer === "mentor"),
    { ids, draft, selection } = useMentorStore();
  const [plan, schedule] = useState(false),
    [busy, wait] = useState(false);
  const [result, answer] = useState<{
    answer: string;
    refs: { id?: string; name: string; location: string; text: string }[];
  }>();
  const controller = useRef<AbortController>();
  useEffect(() => {
    if (!open) {
      controller.current?.abort();
      answer(undefined);
      schedule(false);
    }
  }, [open]);
  function close() {
    useAppStore.setState({ drawer: undefined });
  }
  if (!data) return null;
  async function send() {
    const q = draft.trim();
    if (busy) {
      controller.current?.abort();
      return;
    }
    if (!q || useChatStore.getState().modelSwitching) return;
    if (!ids.length && !selection) {
      close();
      change({ draft: "" });
      study.route(3);
      ask(q);
      return;
    }
    const active = new AbortController();
    controller.current = active;
    wait(true);
    answer(undefined);
    try {
      const r = await api("tutor", { q, ids, selection }, active.signal);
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
        {open && <ModelPicker busy={busy} />}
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
          }}
          options={Object.values(data.items).map((x) => ({
            value: x.id,
            label: x.name + " · " + x.course,
          }))}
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
        <Space wrap>
          <Button
            type="primary"
            data-testid="send"
            disabled={!busy && (switching || !draft.trim())}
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
                {r.id && r.location !== "选中文字或字幕" && (
                  <Button
                    type="link"
                    onClick={() => {
                      close();
                      if (r.id) void excerpt(r.id, r.location ?? "", r.text);
                    }}
                  >
                    定位原文
                  </Button>
                )}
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
