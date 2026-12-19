import { confirmAction } from "./confirmAction";
import { useState, useEffect, useRef } from "react";
import { Button, Input, Select, Checkbox, Alert, Spin, Divider } from "antd";
import {
  api,
  tell,
  closeBox,
  campus,
  desktopMode,
  reminders,
  saveSettings,
  verifyFiles,
  codexDock,
  setModel,
  modal,
} from "./workspace";

export function ServiceForm({ section }) {
  const [result, set] = useState(),
    [version, reload] = useState(0);
  const [error, fail] = useState("");
  const paths = {
    canvas: "connections",
    ai: "connections",
    storage: "storage",
    sync: "dashboard",
    codex: "agentConfig",
  };
  useEffect(() => {
    const req = new AbortController();
    fail("");
    set(null);
    api(paths[section], {}, req.signal)
      .then(set)
      .catch((e) => {
        if (!req.signal.aborted) fail(e.message);
      });
    return () => req.abort();
  }, [section, version]);
  const Form = {
    canvas: Connection,
    ai: Connection,
    storage: Storage,
    sync: Sync,
    codex: Codex,
  }[section];
  return (
    <div
      className="serviceForm"
      id={"service-" + section}
      data-testid={"form-" + section}
    >
      {error ? (
        <Alert
          type="error"
          message={error}
          action={<Button onClick={() => reload(version + 1)}>重试</Button>}
        />
      ) : result ? (
        <Form
          config={result}
          section={section}
          refresh={() => reload(version + 1)}
        />
      ) : (
        <Spin />
      )}
    </div>
  );
}
function Connection({ config: c, section, refresh }) {
  const canvas = section === "canvas",
    stored = canvas ? c.hasToken : c.hasKey;
  const models = ["deepseek-chat", "deepseek-reasoner", "qwen3.8-27b", "qwen"];
  const [mode, source] = useState(c.MODE),
    [model, choose] = useState(models.includes(c.MODEL) ? c.MODEL : ""),
    [clear, erase] = useState(false),
    [busy, wait] = useState(false),
    [message, status] = useState("");
  const ref = useRef();
  async function send(test, reset = false) {
    const form = ref.current;
    if (!reset && !form.reportValidity()) return;
    const body = reset
      ? { CANVAS_URL: c.CANVAS_URL, MODE: "demo", clear: true }
      : Object.fromEntries(new FormData(form));
    wait(true);
    status(test ? "正在测试连接…" : "正在保存…");
    try {
      const r = await api("connections", { ...body, section, test });
      if (test) status(r.message);
      else if (canvas) location.reload();
      else {
        setModel(clear || (!stored && !body.API_KEY) ? "本地规则" : body.MODEL);
        tell("模型设置已保存");
        closeBox();
        refresh();
      }
    } catch (e) {
      status(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <form
      id="connectionForm"
      autoComplete="off"
      ref={ref}
      onInput={() => status("")}
      onSubmit={(e) => {
        e.preventDefault();
        send(false);
      }}
    >
      <h2>{canvas ? "Canvas 账号" : "AI 模型"}</h2>
      {canvas && <p>粘贴新账号的令牌，验证通过后才会替换当前账号。</p>}
      <fieldset disabled={busy}>
        {canvas ? (
          <>
            <label>
              课程来源
              <input type="hidden" name="MODE" value={mode} />
              <Select
                aria-label="课程来源"
                value={mode}
                onChange={source}
                options={[
                  { value: "demo", label: "演示课程" },
                  { value: "live", label: "我的 Canvas 课程" },
                ]}
              />
            </label>
            <label>
              Canvas 站点
              <Input
                name="CANVAS_URL"
                type="url"
                required
                defaultValue={c.CANVAS_URL}
              />
            </label>
          </>
        ) : (
          <>
            <label>
              模型服务地址 · Base URL
              <Input
                type="url"
                required
                name="API_BASE_URL"
                defaultValue={c.API_BASE_URL}
              />
            </label>
            <label>
              模型
              <Select
                data-testid="model-picker"
                aria-label="模型"
                value={model}
                onChange={choose}
                options={[
                  ...models.map((m, i) => ({
                    value: m,
                    label:
                      [
                        "DeepSeek V4 Flash",
                        "DeepSeek 推理",
                        "Qwen3.8-27B",
                        "Qwen3.8-27B",
                      ][i] +
                      " · " +
                      m,
                  })),
                  { value: "", label: "自定义调用名" },
                ]}
              />
            </label>
            {model ? (
              <input type="hidden" name="MODEL" value={model} />
            ) : (
              <Input
                required
                name="MODEL"
                placeholder="输入模型调用名"
                defaultValue={models.includes(c.MODEL) ? "" : c.MODEL}
              />
            )}
          </>
        )}
        <label>
          {canvas ? "Canvas Token" : "API Key"} · {stored ? "已保存" : "未配置"}
          <Input.Password
            name={canvas ? "CANVAS_TOKEN" : "API_KEY"}
            autoComplete="new-password"
            disabled={clear}
            placeholder={stored ? "留空保留，输入新值替换" : "粘贴到这里"}
            onChange={(e) => {
              if (canvas && e.target.value) source("live");
            }}
          />
        </label>
        {(c.vaultAvailable || (canvas ? c.protectedCanvas : c.protectedAI)) && (
          <Checkbox
            name="protected"
            defaultChecked={canvas ? c.protectedCanvas : c.protectedAI}
          >
            使用系统凭据库保存{canvas ? "令牌" : "密钥"}
          </Checkbox>
        )}
        {!canvas && stored && (
          <Checkbox
            name="clear"
            checked={clear}
            onChange={(e) => erase(e.target.checked)}
          >
            删除已保存的密钥，改用本地规则
          </Checkbox>
        )}
        {canvas ? (
          <details>
            <summary>在哪里获取 Canvas Token？</summary>打开{" "}
            <a
              href="https://oc.sjtu.edu.cn/profile/settings"
              target="_blank"
              rel="noopener"
            >
              Canvas 账户设置 ↗
            </a>
            ，在“已批准的集成”中新建访问令牌，复制后粘贴到上方。
          </details>
        ) : (
          <p>
            测试只发送一条简短消息，不含课程资料。未配置密钥时使用本地规则。
          </p>
        )}
        <div id="connectionStatus" role="status">
          {message}
        </div>
        <div className="flow">
          {canvas && stored && (
            <Button
              danger
              disabled={busy}
              onClick={async () => {
                if (
                  await confirmAction(
                    "清除已保存的 Canvas 令牌并返回演示课程？",
                  )
                )
                  send(false, true);
              }}
            >
              清除 Canvas 令牌
            </Button>
          )}
          <Button id="probe" disabled={busy} onClick={() => send(true)}>
            测试连接
          </Button>
          <Button type="primary" htmlType="submit" disabled={busy}>
            {canvas ? "保存并同步" : "保存模型"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
function Storage({ config: s }) {
  return (
    <form
      id="storeForm"
      onSubmit={async (e) => {
        e.preventDefault();
        await api("storage", Object.fromEntries(new FormData(e.currentTarget)));
        closeBox();
        tell("存储设置已保存");
      }}
    >
      <h2>下载与存储</h2>
      {["local", "cloud"].map((key, i) => (
        <section key={key}>
          <label>
            {i ? "交大云盘客户端同步目录" : "本地下载目录"}
            <Input
              name={key}
              placeholder={i ? "选择云盘客户端已同步的目录" : s.default}
              defaultValue={s[key]}
            />
          </label>
          {desktopMode && (
            <Button onClick={() => campus(key)}>浏览文件夹…</Button>
          )}
          <Checkbox
            name={i ? "cloudMirror" : "mirror"}
            defaultChecked={i ? s.cloudMirror : s.mirror}
          >
            {i ? "同步课程时自动写入云盘同步目录" : "自动下载新增或更新的资料"}
          </Checkbox>
        </section>
      ))}
      <section>
        <label>
          Markdown 笔记目录（可选 Obsidian 仓库）
          <Input
            name="vault"
            defaultValue={s.vault}
            placeholder="默认保存在当前账号的笔记目录"
          />
        </label>
        {desktopMode && (
          <Button onClick={() => campus("vault")}>选择笔记目录…</Button>
        )}
        <small>更改后读取新目录，不会移动旧笔记。</small>
      </section>
      <p>按课程保留文件夹，同名不同内容保留两份。云端进度以客户端为准。</p>
      <Button htmlType="submit" type="primary" className="primary">
        保存
      </Button>
    </form>
  );
}
function Sync({ config: b, refresh }) {
  const d = b.desktop,
    p = reminders();
  const [hours, changeHours] = useState(p.threshold),
    [minutes, cadence] = useState(d.enabled ? d.minutes : p.minutes);
  const [resident, keep] = useState(d.enabled),
    [login, auto] = useState(d.login),
    [notify, enable] = useState(!desktopMode && p.notify && !d.enabled);
  return (
    <>
      <h2>同步与提醒</h2>
      <label>
        作业临期提前（小时）
        <Input
          type="number"
          min={1}
          max={8760}
          id="threshold"
          value={hours}
          onChange={(e) => changeHours(+e.target.value)}
        />
      </label>
      <label>
        自动同步
        <select
          id="cadence"
          value={minutes}
          onChange={(e) => cadence(+e.target.value)}
        >
          {[0, 5, 15, 30, 60].map((n) => (
            <option key={n} value={n}>
              {n ? "每 " + n + " 分钟" : "关闭"}
            </option>
          ))}
        </select>
      </label>
      {desktopMode ? (
        <input type="checkbox" hidden id="desktop" />
      ) : (
        <Checkbox
          id="desktop"
          checked={notify}
          onChange={(e) => {
            enable(e.target.checked);
            if (e.target.checked) {
              keep(false);
              auto(false);
            }
          }}
        >
          浏览器通知（需保持网页打开）
        </Checkbox>
      )}
      <Checkbox
        id="resident"
        checked={resident}
        onChange={(e) => {
          keep(e.target.checked);
          if (e.target.checked) enable(false);
          else auto(false);
        }}
      >
        后台常驻通知
      </Checkbox>
      <p>
        关闭窗口后继续同步。请保持本机服务运行，使用 WSL
        时还需保持发行版运行。待办按指定时间提醒。
      </p>
      <Checkbox
        id="login"
        checked={login}
        onChange={(e) => {
          auto(e.target.checked);
          if (e.target.checked) {
            keep(true);
            enable(false);
          }
        }}
      >
        登录系统时自动启动
      </Checkbox>
      <p>
        {b.error}
        {Date.parse(b.snooze) > Date.now() &&
          "暂停提醒至 " + new Date(b.snooze).toLocaleString()}
      </p>
      <div className="flow">
        <Button
          type="primary"
          className="primary"
          onClick={async () => {
            if (
              await saveSettings({
                hours,
                minutes,
                resident,
                login,
                enabled: notify,
              })
            )
              refresh();
          }}
        >
          保存
        </Button>
        {d.enabled && (
          <Button
            onClick={async () => {
              await api("snooze");
              refresh();
            }}
          >
            稍后提醒 · 1 小时
          </Button>
        )}
      </div>
      <Divider />
      <div className="flow">
        <Button onClick={verifyFiles}>核验缓存文件</Button>
        <Button
          danger
          onClick={async () => {
            if (await confirmAction("停止本机服务和定时任务？")) {
              await api("exit");
              modal("message", "服务已停止，请重新启动。");
            }
          }}
        >
          退出服务
        </Button>
      </div>
    </>
  );
}
function Codex({ config }) {
  const [info, set] = useState({}),
    [busy, wait] = useState(""),
    [msg, status] = useState("");
  async function run(op) {
    const edit = ["add", "remove"].includes(op);
    if (
      edit &&
      !(await confirmAction(
        op === "add"
          ? "向当前用户的 Codex 注册 zhike，允许读取课程和发起技能？"
          : "移除 zhike MCP 注册？不会退出登录。",
      ))
    )
      return;
    if (
      op === "probe" &&
      !(await confirmAction(
        "发送一条不含课程内容的测试消息？将使用 Codex 额度。",
      ))
    )
      return;
    wait(op);
    status("");
    try {
      const r = await api("codex", {
        op,
        confirm: edit,
        key: crypto.randomUUID(),
      });
      if (op === "probe") status("Codex 已回答：" + r.message.slice(0, 80));
      else if (op === "test")
        status(
          "连接正常，已发现 " + r.tools.length + " 项工具并读取技能列表。",
        );
      else set(r);
    } catch (e) {
      status(e.message);
    } finally {
      wait("");
    }
  }
  useEffect(() => {
    run("status");
  }, []);
  const registered = info.registration === "connected",
    v = config.mcpServers.zhike;
  return (
    <>
      <h2>Codex CLI</h2>
      <p>
        在知课里提问无需注册 MCP。使用 Codex 账号额度，与学校 API Key 分开。
      </p>
      <p id="cliStatus">
        {busy
          ? "正在连接…"
          : info.installed
            ? info.version +
              (info.loggedIn ? " · 已登录" : " · 请执行 codex login")
            : "未找到 Codex CLI"}
      </p>
      <div className="flow">
        <Button
          type="primary"
          id="askCodex"
          disabled={!info.loggedIn}
          onClick={codexDock}
        >
          用 Codex 提问
        </Button>
        <Button
          disabled={!info.loggedIn || !!busy}
          onClick={() => run("probe")}
        >
          测试回答
        </Button>
        <Button disabled={!!busy} onClick={() => run("status")}>
          重新检测
        </Button>
      </div>
      <details>
        <summary>如何安装和登录？</summary>在运行知课后端的系统中执行（WSL
        用户请在 WSL 终端执行），然后重启知课。
        <pre>{"npm install -g @openai/codex\ncodex login"}</pre>
      </details>
      <Divider />
      <h3>让外部助手查询知课</h3>
      <p>
        {registered
          ? "已注册 zhike，请在新的 Codex 会话中查询课程。"
          : info.registration === "conflict"
            ? "发现同名配置，请先在终端核对。"
            : "尚未注册 MCP"}
      </p>
      <div className="flow">
        <Button
          disabled={
            !!busy || !info.installed || info.registration === "conflict"
          }
          onClick={() => run(registered ? "remove" : "add")}
        >
          {registered ? "断开 MCP" : "连接 MCP"}
        </Button>
        <Button disabled={!!busy} onClick={() => run("test")}>
          测试工具连接
        </Button>
      </div>
      <p role="status">{msg}</p>
      <details>
        <summary>手动配置与其他 MCP 客户端</summary>
        <pre>
          codex mcp add zhike --{" "}
          {[v.command, ...v.args].map((x) => JSON.stringify(x)).join(" ")}
        </pre>
        <pre id="mcp">{JSON.stringify(config, null, 2)}</pre>
        <Button
          onClick={() =>
            navigator.clipboard
              .writeText(JSON.stringify(config, null, 2))
              .then(() => tell("已复制"))
          }
        >
          复制 MCP 配置
        </Button>
      </details>
    </>
  );
}
