import type { Outputs } from "../api/endpoints";
import CodexModel from "./CodexModel";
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
  setModel,
  modal,
} from "./workspace";

import { connectionsQuery } from "../api/queries";
export function ServiceForm({ section }: { section: string }) {
  const [result, set] = useState<React.ReactNode>(null),
    [version, reload] = useState(0);
  const [error, fail] = useState("");
  const paths: Record<
    string,
    "connections" | "storage" | "dashboard" | "agentConfig"
  > = {
    canvas: "connections",
    ai: "connections",
    storage: "storage",
    sync: "dashboard",
    codex: "agentConfig",
  };
  const path = paths[section];
  useEffect(() => {
    const req = new AbortController();
    fail("");
    set(null);
    const timer = setTimeout(
      () => {
        const refresh = () => reload(version + 1);
        const result =
          path === "connections"
            ? connectionsQuery
                .read()
                .then((config) => (
                  <Connection
                    key={section}
                    section={section}
                    config={config}
                    refresh={refresh}
                  />
                ))
            : path === "storage"
              ? api(path, {}, req.signal).then((config) => (
                  <Storage config={config} />
                ))
              : path === "dashboard"
                ? api(path, {}, req.signal).then((config) => (
                    <Sync config={config} refresh={refresh} />
                  ))
                : api("agentConfig", {}, req.signal).then((config) => (
                    <Codex config={config} />
                  ));
        result
          .then((value) => {
            if (!req.signal.aborted) set(value);
          })
          .catch((e) => {
            if (!req.signal.aborted) fail(e.message);
          });
      },
      path === "connections" ? 90 : 0,
    );
    return () => {
      clearTimeout(timer);
      req.abort();
    };
  }, [path, section, version]);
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
        result
      ) : (
        <Spin />
      )}
    </div>
  );
}
function Connection({
  config: c,
  section,
  refresh,
}: {
  config: Outputs["connections"];
  section: string;
  refresh: () => void;
}) {
  const canvas = section === "canvas";
  const [provider, setProvider] = useState(c.AI_PROVIDER || "api"),
    [clear, erase] = useState(false),
    [busy, wait] = useState(false),
    [message, status] = useState("");
  const ref = useRef<HTMLFormElement>(null);
  const [account, selectAccount] = useState(c.activeCanvasAccount || "");
  const [profileId, selectProfile] = useState(c.activeModelProfile || "");
  const profiles = c.modelProfiles || [];
  const [routes, route] = useState(c.taskRoutes || {});
  const profile = profiles.find((row) => row.id === profileId);
  const modelFieldsKey = `${profileId}:${provider}`;
  const savedAccounts = c.canvasAccounts || [];
  const usesKey = canvas || provider === "api";
  async function manage(op: string) {
    const selected = savedAccounts.find((row) => row.id === account);
    if (
      op === "delete" &&
      (!selected ||
        !(await confirmAction(
          `删除本机保存的账号「${selected.name}」？${account === c.activeCanvasAccount ? "删除当前账号后将返回演示课程。" : ""}`,
        )))
    )
      return;
    wait(true);
    status(op === "switch" ? "正在验证账号…" : "正在更新账号…");
    try {
      await api("connections", { section, op, id: account });
      if (op !== "delete" || account === c.activeCanvasAccount)
        location.reload();
      else {
        tell("已删除保存的账号");
        refresh();
      }
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      status(e.message);
    } finally {
      wait(false);
    }
  }
  async function send(test = false) {
    const form = ref.current;
    if (!form?.reportValidity()) return;
    const body = Object.fromEntries(new FormData(form));
    if (canvas) Object.assign(body, { MODE: "live", op: "add" });
    else Object.assign(body, { op: "profile", id: profileId });
    wait(true);
    status(test ? "正在测试连接…" : "正在保存…");
    try {
      const r = await api("connections", { ...body, section, test });
      if (test) status(r.message);
      else if (canvas) location.reload();
      else {
        setModel(r.model);
        window.dispatchEvent(new Event("model-profiles-changed"));
        tell("模型设置已保存");
        closeBox();
        refresh();
      }
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      status(e.message);
    } finally {
      wait(false);
    }
  }
  async function deleteProfile() {
    if (!profile || !(await confirmAction(`删除模型配置「${profile.name}」？`)))
      return;
    wait(true);
    try {
      const r = await api("connections", {
        section: "ai",
        op: "delete",
        id: profile.id,
      });
      setModel(r.model);
      window.dispatchEvent(new Event("model-profiles-changed"));
      refresh();
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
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
      {canvas && <p>选择已保存的账号即可切换。新账号只需输入一次令牌。</p>}
      <fieldset disabled={busy}>
        {canvas ? (
          <>
            <label>
              已保存账号
              <Select
                aria-label="已保存账号"
                value={account || undefined}
                onChange={selectAccount}
                placeholder={
                  savedAccounts.length ? "请选择账号" : "暂无已保存账号"
                }
                options={savedAccounts.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
              />
            </label>
            <div className="flow">
              <Button
                disabled={!account || busy || account === c.activeCanvasAccount}
                onClick={() => manage("switch")}
              >
                切换到此账号
              </Button>
              <Button
                danger
                disabled={!account || busy}
                onClick={() => manage("delete")}
              >
                删除账号
              </Button>
              <Button
                disabled={busy || c.MODE === "demo"}
                onClick={() => manage("demo")}
              >
                使用演示课程
              </Button>
            </div>
            <Divider />
            <h3>添加账号或更新令牌</h3>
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
            <p>
              选择接入方式，或编辑已保存的模型。切换接入方式会新建配置，原配置保留。
            </p>
            {profiles.length > 0 && (
              <details>
                <summary>按任务选择模型</summary>
                <div className="stack">
                  {Object.entries({
                    answer: "随课问答",
                    study: "摘要与复习",
                    extract: "作业与公告分析",
                    search: "资料检索",
                    skill: "生成技能",
                    fallback: "网络故障时备用",
                  }).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <Select
                        aria-label={label}
                        value={routes[key] || ""}
                        options={[
                          {
                            value: "",
                            label:
                              key === "fallback" ? "不启用" : "跟随当前模型",
                          },
                          ...profiles.map((p) => ({
                            value: p.id,
                            label: p.name + " · " + p.AI_PROVIDER,
                          })),
                        ]}
                        onChange={(id) => route({ ...routes, [key]: id })}
                      />
                    </label>
                  ))}
                  <span>
                    启用备用模型后，网络故障且尚未收到回答时，会将同一份材料发送给备用模型。
                  </span>
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      wait(true);
                      try {
                        await api("taskRoutes", routes);
                        connectionsQuery.invalidate();
                        tell("已保存任务模型");
                      } catch (e) {
                        tell(String(e));
                      } finally {
                        wait(false);
                      }
                    }}
                  >
                    保存任务模型
                  </Button>
                </div>
              </details>
            )}
            <label>
              编辑配置
              <Select
                aria-label="编辑模型配置"
                disabled={busy}
                value={profileId}
                onChange={(id) => {
                  selectProfile(id);
                  setProvider(
                    profiles.find((row) => row.id === id)?.AI_PROVIDER ||
                      c.AI_PROVIDER ||
                      "api",
                  );
                  erase(false);
                  status("");
                }}
                options={[
                  { value: "", label: "新增配置" },
                  ...profiles.map((row) => ({
                    value: row.id,
                    label: row.name,
                  })),
                ]}
              />
            </label>
            <label>
              接入方式
              <input type="hidden" name="AI_PROVIDER" value={provider} />
              <Select
                aria-label="模型接入方式"
                value={provider}
                disabled={busy}
                onChange={(value) => {
                  if (profile && value !== profile.AI_PROVIDER)
                    selectProfile("");
                  setProvider(value);
                  erase(false);
                  status("");
                }}
                options={[
                  { value: "api", label: "OpenAI兼容API" },
                  { value: "ollama", label: "本机Ollama" },
                  { value: "codex", label: "Codex CLI" },
                ]}
              />
            </label>
            <label>
              配置名称
              <Input
                key={profileId}
                name="name"
                maxLength={120}
                defaultValue={profile?.name || ""}
                placeholder="可选，留空使用模型名"
              />
            </label>
            {provider !== "codex" && (
              <label>
                模型服务地址 · Base URL
                <Input
                  key={modelFieldsKey}
                  type="url"
                  required
                  name={provider === "ollama" ? "OLLAMA_URL" : "API_BASE_URL"}
                  defaultValue={
                    provider === "ollama"
                      ? profile?.OLLAMA_URL || c.OLLAMA_URL
                      : profile?.API_BASE_URL || c.API_BASE_URL
                  }
                />
              </label>
            )}
            {provider === "codex" ? (
              <CodexModel
                key={profileId}
                profile={profile}
                busy={busy}
                clear={status}
              />
            ) : (
              <label>
                模型名
                <Input
                  key={modelFieldsKey}
                  required
                  name="MODEL"
                  placeholder={
                    provider === "ollama"
                      ? "输入已下载的模型及标签"
                      : "输入服务支持的模型名"
                  }
                  defaultValue={
                    provider ===
                    (profile?.AI_PROVIDER || c.AI_PROVIDER || "api")
                      ? profile?.MODEL || c.MODEL
                      : ""
                  }
                />
              </label>
            )}
          </>
        )}
        {usesKey && (
          <label>
            {canvas
              ? "Canvas 令牌"
              : `API Key · ${profile?.hasKey ? "已保存" : "未配置"}`}
            <Input.Password
              key={modelFieldsKey}
              name={canvas ? "CANVAS_TOKEN" : "API_KEY"}
              autoComplete="new-password"
              disabled={clear}
              required={canvas}
              placeholder={
                !canvas && profile?.hasKey
                  ? "留空保留此配置的密钥"
                  : "粘贴到这里"
              }
            />
          </label>
        )}
        {usesKey &&
          (c.vaultAvailable ||
            (canvas ? c.protectedCanvas : profile?.protected)) && (
            <Checkbox
              key={modelFieldsKey}
              name="protected"
              defaultChecked={canvas ? c.protectedCanvas : profile?.protected}
            >
              使用系统凭据库保存{canvas ? "令牌" : "密钥"}
            </Checkbox>
          )}
        {!canvas && usesKey && profile?.hasKey && (
          <Checkbox
            name="clear"
            checked={clear}
            onChange={(e) => erase(e.target.checked)}
          >
            删除已保存的密钥，改用本地规则
          </Checkbox>
        )}
        {canvas ? (
          <details open={!c.hasToken || !c.activeCanvasAccount}>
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
        ) : provider === "codex" ? null : (
          <p>
            {provider === "ollama"
              ? "请先启动本机Ollama并下载所填模型，无需API Key。"
              : "可接入交大、OpenAI、DeepSeek等兼容服务。未配置API Key时使用本地规则。"}
            测试连接只发送一条简短消息。
          </p>
        )}
        <div id="connectionStatus" role="status">
          {message}
        </div>
        <div className="flow">
          {!canvas && profile && (
            <Button danger disabled={busy} onClick={deleteProfile}>
              删除配置
            </Button>
          )}
          <Button id="probe" disabled={busy} onClick={() => send(true)}>
            测试连接
          </Button>
          <Button type="primary" htmlType="submit" disabled={busy}>
            {canvas ? "保存并切换" : "保存模型"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
function Storage({ config: s }: { config: Outputs["storage"] }) {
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
      {(["local", "cloud"] as const).map((key, i) => (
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
function Sync({
  config: b,
  refresh,
}: {
  config: Outputs["dashboard"];
  refresh: () => void;
}) {
  const d = b.desktop,
    p = reminders();
  const [hours, changeHours] = useState(p.threshold),
    [minutes, cadence] = useState(d.enabled ? d.minutes : p.minutes);
  const [quiet, quietHours] = useState(d.quiet || null);
  const [busy, wait] = useState(false);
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
        <Select
          popupMatchSelectWidth={false}
          id="cadence"
          aria-label="自动同步"
          value={minutes}
          onChange={cadence}
          options={[0, 5, 15, 30, 60].map((value) => ({
            value,
            label: value ? "每 " + value + " 分钟" : "关闭",
          }))}
        />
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
      {resident && (
        <div className="flow">
          <Checkbox
            checked={!!quiet}
            onChange={(e) => quietHours(e.target.checked ? [23, 7] : null)}
          >
            免打扰
          </Checkbox>
          {quiet &&
            quiet.map((v, i) => (
              <Select
                key={i}
                aria-label={i ? "结束时间" : "开始时间"}
                value={v}
                options={Array.from({ length: 24 }, (_, value) => ({
                  value,
                  label: value + ":00",
                }))}
                onChange={(v) =>
                  quietHours(quiet.map((x, j) => (i === j ? v : x)))
                }
              />
            ))}
        </div>
      )}
      <div className="flow">
        <Button
          loading={busy}
          onClick={async () => {
            wait(true);
            try {
              await api("testNotice", {});
              tell("已发送，请查看系统通知");
            } catch (e) {
              tell(e instanceof Error ? e.message : "发送通知失败");
            } finally {
              wait(false);
              refresh();
            }
          }}
        >
          发送测试通知
        </Button>
        {b.nextReminder && (
          <small>
            下次待办提醒：{new Date(b.nextReminder).toLocaleString()}
          </small>
        )}
        {d.enabled && b.nextSync && Date.parse(b.nextSync) > Date.now() && (
          <small>
            下次同步：{new Date(b.nextSync).toLocaleString("zh-CN")}
          </small>
        )}
      </div>
      <details>
        <summary>通知记录 · {b.notices?.length || 0}</summary>
        {b.notices?.map((x, i) => (
          <p key={i}>
            {new Date(x.at).toLocaleString()} · {x.status}
            <br />
            {x.message}
          </p>
        ))}
      </details>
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
                quiet,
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
function Codex({ config }: { config: Outputs["agentConfig"] }) {
  const [info, set] = useState<Outputs["codex"]>({}),
    [busy, wait] = useState(""),
    [msg, status] = useState("");
  async function run(op: string) {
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
    wait(op);
    status("");
    try {
      const r = await api("codex", {
        op,
        confirm: edit,
        key: crypto.randomUUID(),
      });
      if (op === "test")
        status(
          "连接正常，已发现 " +
            (r.tools?.length ?? 0) +
            " 项工具并读取技能列表。",
        );
      else set(r);
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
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
      <h2>允许外部 AI 访问知课（MCP）</h2>
      <p>
        此处管理外部助手对知课工具的访问。只想用 Codex 回答问题？请到「AI
        模型」选择 Codex CLI，无需注册 MCP。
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
