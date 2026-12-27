import type { Outputs } from "../api/endpoints";
import { useEffect, useState } from "react";
import { Alert, Button, Select, Tag, Spin } from "antd";
import { api } from "../api/endpoints";

const effortLabels: Record<string, string> = {
  none: "关闭",
  minimal: "最少",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "极高",
  max: "最大",
  ultra: "超高",
  persistent: "持续",
};

export default function CodexModel({
  profile,
  busy,
  clear,
}: {
  profile?: { MODEL?: string; CODEX_EFFORT?: string };
  busy: boolean;
  clear: (value: string) => void;
}) {
  const [info, setInfo] = useState<Outputs["codex"] | null>(null);
  const [revision, reload] = useState(0);
  const [model, choose] = useState(profile?.MODEL || "default");
  const [effort, change] = useState(profile?.CODEX_EFFORT || "");
  const [action, run] = useState("");
  const [notice, report] = useState("");
  function refresh() {
    clear("");
    report("");
    reload((n) => n + 1);
  }
  useEffect(() => {
    const c = new AbortController();
    setInfo(null);
    api("codex", { op: "models" }, c.signal)
      .then(setInfo)
      .catch((e) => {
        if (!c.signal.aborted) setInfo({ warning: e.message });
      });
    return () => c.abort();
  }, [revision]);

  useEffect(() => {
    if (!action) return;
    let timer: ReturnType<typeof setTimeout>;
    const c = new AbortController();
    async function poll(first: boolean) {
      try {
        if (action === "login") {
          if (first)
            await api("codex", { op: "login", confirm: true }, c.signal);
          else if (
            (await api("codex", { op: "loginStatus" }, c.signal)).finished
          ) {
            run("");
            refresh();
            return;
          }
          report("请在浏览器完成授权，然后回到知课。");
        } else {
          const r = await api(
            "runtime",
            { key: "codex", op: first ? "install" : "status", confirm: true },
            c.signal,
          );
          const job = r.jobs.codex;
          if (job.state === "ready") {
            run("");
            refresh();
            return;
          }
          if (job.state === "error") throw Error(job.text);
          report(job.text ?? "");
        }
        if (!c.signal.aborted) timer = setTimeout(() => poll(false), 1800);
      } catch (cause) {
        const e = cause instanceof Error ? cause : Error(String(cause));
        if (!c.signal.aborted) {
          report(e.message);
          run("");
        }
      }
    }
    poll(true);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [action]);

  const models = info?.models || [];
  const selected = models.find((m) => m.id === model);
  const options = [
    { label: "跟随 Codex 默认模型", value: "default" },
    ...models.map((m) => ({ value: m.id, label: m.name || m.id })),
  ];
  if (!selected && model !== "default")
    options.push({ label: model, value: model });
  const efforts = selected?.efforts || [];
  return (
    <div className="codexModel">
      <div className="cliState">
        <div>
          {!info ? (
            <Spin size="small" />
          ) : (
            <Tag color={info.loggedIn ? "success" : "warning"}>
              {info.loggedIn
                ? "已登录"
                : info.installed
                  ? "待登录"
                  : info.installed === false
                    ? "未安装"
                    : "检测失败"}
            </Tag>
          )}
          <strong>
            {info
              ? [info.system, info.version].filter(Boolean).join(" · ")
              : " 正在检测本机 Codex…"}
          </strong>
        </div>
        <Button disabled={busy || !!action || !info} onClick={refresh}>
          重新检测
        </Button>
      </div>
      <p>
        直接使用本机 Codex
        登录状态，无需填写服务地址或密钥。提问和引用的资料会发送给 Codex。
      </p>
      {info?.warning && <Alert type="warning" message={info.warning} />}
      {info?.installed === false && (
        <Button loading={!!action} onClick={() => run("install")}>
          下载并安装 Codex CLI
        </Button>
      )}
      {info?.installed && !info.loggedIn && (
        <div className="flow">
          <Button loading={!!action} onClick={() => run("login")}>
            打开登录页面
          </Button>
          <small>
            若浏览器未打开，可在本机终端运行 codex login，再重新检测。
          </small>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="cliChoices">
        <label>
          模型
          <input type="hidden" name="MODEL" value={model} />
          <Select
            aria-label="Codex 模型"
            showSearch
            optionFilterProp="label"
            disabled={busy}
            value={model}
            options={options}
            onChange={(v) => {
              choose(v);
              change("");
              clear("");
            }}
          />
        </label>
        <label>
          推理强度
          <input type="hidden" name="CODEX_EFFORT" value={effort} />
          <Select
            aria-label="推理强度"
            value={effort}
            disabled={busy || !efforts.length}
            onChange={(v) => {
              change(v);
              clear("");
            }}
            options={[
              { label: "跟随默认设置", value: "" },
              ...efforts.map((value) => ({
                value,
                label: (effortLabels[value] || value) + " · " + value,
              })),
            ]}
          />
        </label>
      </div>
      {model === "default" && (
        <small>
          按本机配置运行。选择具体模型后可调整推理强度，测试连接会显示实际使用的模型。
        </small>
      )}
    </div>
  );
}
