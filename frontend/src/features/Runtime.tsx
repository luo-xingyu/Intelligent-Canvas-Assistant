import { modal } from "./workspace";
import { useEffect, useState } from "react";
import { Button, Progress, Popconfirm, Alert } from "antd";
import { api, type Health, type RuntimeJob } from "../api/endpoints";
import { useAppStore } from "../stores/useAppStore";

const labels: Record<string, string[]> = {
  browser: [
    "校园登录浏览器与系统依赖",
    "未找到可用浏览器时，下载 Chromium（Windows 约 320 MB，Linux 约 210 MB），仅安装到当前用户目录。",
  ],
  embedding: ["本地向量检索", "Qwen3-Embedding-0.6B · 约 625 MB"],
  rerank: ["本地精排", "BGE Reranker Base · 约 296 MB"],
  codex: ["Codex CLI", "从 npm 下载官方客户端，仅供知课使用。"],
  ocr: ["图片文字识别", "RapidOCR"],
};

export function Runtime({ resume }: {resume?: () => void}) {
  const [health, show] = useState<Health | null>(null);
  async function exportReport() {
    try {
      const data = await api("runtime", { op: "diagnostics" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      link.download = "zhike-diagnostics.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
      report((e as Error).message);
    }
  }
  async function scan() {
    action({ op: "scan" });
    show({ busy: true });
    try {
      show(await api("accountHealth", {}));
    } catch (e) {
      show({ error: (e as Error).message });
    }
  }
  const [jobs, set] = useState<Record<string, RuntimeJob>>({});
  const [error, report] = useState("");
  const [request, action] = useState<{op:string; key?:string; confirm?:boolean}>({ op: resume ? "status" : "scan" });
  useEffect(() => {
    let timer: number | undefined;
    const controller = new AbortController();
    async function poll(body: typeof request) {
      try {
        const result = await api("runtime", body, controller.signal);
        if (controller.signal.aborted) return;
        set(result.jobs);
        const embedding = result.jobs.embedding;
        if (!resume && embedding?.state === "ready") {
          useAppStore.setState(({ snapshot }) =>
            snapshot && snapshot.rag !== embedding.enabled
              ? { snapshot: { ...snapshot, rag: embedding.enabled } }
              : {},
          );
        }
        report("");
        const browser = result.jobs.browser;
        if (resume && browser?.state === "ready" && request.op !== "status") {
          resume();
          return;
        }
        if (Object.values(result.jobs).some((j) => j.state === "busy"))
          timer = window.setTimeout(() => poll({ op: "status" }), 700);
      } catch (e) {
        if (!controller.signal.aborted) report((e as Error).message);
      }
    }
    poll(request);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [request]);
  return (
    <div className="stack">
      {!resume && (
        <>
          <div className="flow">
            <h3>运行环境</h3>
            <Button loading={health?.busy} onClick={scan}>
              一键检查环境与登录
            </Button>
            <Button onClick={exportReport} title="仅含系统、版本和组件状态，不含账号、密钥或课程资料">
              导出诊断信息
            </Button>
          </div>
          {health?.error && <Alert message={health.error} />}
          {health?.canvas && (
            <div className="flow">
              <span>Canvas · {health.canvas}</span>
              {(["pan", "video"] as const).map((site) => (
                <Button key={site} onClick={() => modal("school", { site })}>
                  {site === "pan" ? "交大云盘" : "课程录屏"} · {health[site]}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
      {error && <Alert type="error" message={error} />}
      {(resume ? ["browser"] : Object.keys(labels)).map((key) => {
        const [name, desc] = labels[key];
        const job = jobs[key] || {};
        const busy = job.state === "busy";
        const ready = job.state === "ready";
        const model = ["embedding", "rerank"].includes(key);
        const go = (op: string) => action({ op, key, confirm: true });
        return (
          <div
            key={key}
            data-testid={"runtime-" + key}
            className="preference"
            style={{ flexWrap: "wrap", gap: 12 }}
          >
            <div style={{ flex: "1 1 240px" }}>
              <b>{name}</b>
              {(resume || !ready || model) && <div>{desc}</div>}
              {(!resume || busy || request.op !== "status") && (
                <div role="status">{job.text}</div>
              )}
              {busy && job.percent != null && (
                <Progress
                  percent={Math.min(job.percent, 100)}
                  size="small"
                  status="active"
                />
              )}
            </div>
            {!busy && (
              <div className="flow">
                {!resume && (
                  <Button onClick={() => go("check")}>
                    {key === "browser" ? "试开窗口" : "检测"}
                  </Button>
                )}
                {ready && model && (
                  <Button
                    onClick={() => go(job.enabled ? "disable" : "enable")}
                  >
                    {job.enabled ? "停用" : "启用"}
                  </Button>
                )}
                {key === "ocr" && (
                  <>
                    <Popconfirm title="下载独立识别模型？" description="约 15 MB，校验通过后启用，不影响原有资料。"
                      onConfirm={() => go("repairOCR")} okText="下载" cancelText="取消">
                      <Button>{job.managed || !ready ? "修复识别模型" : "安装独立模型"}</Button>
                    </Popconfirm>
                    {job.managed && (
                      <Popconfirm title="移除独立模型并恢复内置识别？" onConfirm={() => go("removeOCR")}
                        okText="移除" cancelText="取消">
                        <Button>恢复内置</Button>
                      </Popconfirm>
                    )}
                  </>
                )}
                {key !== "ocr" && (resume || !ready) && (
                  <Popconfirm
                    title={
                      key === "browser"
                        ? "下载并修复登录组件？"
                        : "下载" + name + "？"
                    }
                    description={desc}
                    okText="确认下载"
                    cancelText="暂不下载"
                    onConfirm={() => go("install")}
                  >
                    <Button type="primary">
                      {resume
                        ? "下载并继续"
                        : job.state === "error"
                          ? "修复"
                          : "下载"}
                    </Button>
                  </Popconfirm>
                )}
                {job.system && (
                  <Popconfirm
                    title="允许系统安装浏览器依赖？"
                    description="系统将弹窗请求管理员授权，安装共享图形库或 Chromium。"
                    onConfirm={() => go("system")}
                    okText="继续"
                    cancelText="取消"
                  >
                    <Button>授权安装系统组件</Button>
                  </Popconfirm>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
