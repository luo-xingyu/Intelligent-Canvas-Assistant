import { useEffect, useState } from "react";
import { Alert, Button, Empty, Spin, Tag } from "antd";
import { api, type Outputs, type Inputs } from "../api/endpoints";
import { useAppStore } from "../stores/useAppStore";

export default function IndexTasks() {
  const profile = useAppStore((s) => s.snapshot?.profile);
  const [state, set] = useState<Outputs["background"]>(),
    [error, fail] = useState(""),
    [version, reload] = useState(0),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!profile) return;
    const c = new AbortController();
    let timer: number | undefined;
    async function poll() {
      try {
        const result = await api("background", { profile: profile! }, c.signal);
        if (!c.signal.aborted) {
          set(result);
          fail("");
        }
      } catch (e) {
        if (!c.signal.aborted)
          fail(e instanceof Error ? e.message : "无法读取索引状态");
      }
      if (!c.signal.aborted) timer = window.setTimeout(poll, 2000);
    }
    void poll();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [profile, version]);
  async function change(op: Inputs["background"]["op"], id?: string) {
    if (!profile) return;
    wait(true);
    try {
      await api("background", { op, id, profile });
      reload((v) => v + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : "操作失败");
    } finally {
      wait(false);
    }
  }
  if (!state)
    return error ? <Alert type="warning" message={error} /> : <Spin />;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {error && <Alert type="warning" message={error} />}
      <div className="flow between">
        <h3>课件正文索引</h3>
        <Button
          size="small"
          disabled={busy}
          onClick={() => change(state.paused ? "resume" : "pause")}
        >
          {state.paused ? "继续索引" : "暂停索引"}
        </Button>
      </div>
      <p>
        已索引 {state.indexed} · 待处理 {state.pending.length} · 失败{" "}
        {state.failed.length}
      </p>
      {state.name && !state.paused && (
        <Alert
          type="info"
          message={state.name}
          description={
            state.pages ? "已处理 " + state.pages + " 页" : "正在解析文档"
          }
        />
      )}
      {state.paused && (
        <Alert type="warning" message="索引已暂停，已处理的 PDF 页面会保留。" />
      )}
      {!state.pending.length && !state.failed.length && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="暂无待处理课件"
        />
      )}
      {state.failed.map((f) => (
        <div key={f.id} className="resource">
          <span>
            {f.name}
            <small>{f.error}</small>
          </span>
          <Button
            size="small"
            disabled={busy}
            onClick={() => change("retry", f.id)}
          >
            重试
          </Button>
        </div>
      ))}
      {state.pending
        .filter((f) => f.name !== state.name || state.paused)
        .map((f) => (
          <div key={f.id} className="resource">
            <span>{f.name}</span>
            {state.paused ? (
              <Tag>已暂停</Tag>
            ) : (
              <Button
                type="link"
                disabled={busy}
                onClick={() => change("first", f.id)}
              >
                优先处理
              </Button>
            )}
          </div>
        ))}
      <small>后台只处理本机已缓存且不超过 32 MB 的课件。</small>
    </div>
  );
}
