import type { Outputs, Inputs, Skill } from "../api/endpoints";
import { confirmAction } from "./confirmAction";
import { useState, useEffect } from "react";
import { Button, Input, Select, Checkbox, Spin, Upload } from "antd";
import {
  study,
  api,
  closeBox,
  tell,
  data,
  all,
  modal,
  fmt,
  useDialog,
} from "./workspace";
const toolNames: Record<string, string> = {
  同步: "同步课程",
  作业: "查找作业",
  要求: "提取作业要求",
  公告: "查找公告",
  评分: "查看评分",
  资料: "查找资料",
  待办: "预览待办",
  下载: "打包下载",
  合并: "合并资料",
  摘要: "生成摘要",
};
const parents: Record<string, string> = {
  要求: "作业",
  待办: "公告",
  下载: "资料",
  合并: "资料",
  摘要: "资料",
};
const choices: Record<string, string[]> = {
  作业: ["未交", "未来三天未交", "本周未交", "下周未交", "已提交", "全部"],
  公告: ["最新", "最新会议", "最新考试", "全部"],
  评分: ["最新", "全部"],
  资料: ["课件", "讲义", "试题", "实验资料", "阅读材料", "作业附件"],
};
export function Skills({ logsOnly = false }: { logsOnly?: boolean } = {}) {
  const [board, set] = useState<Outputs["dashboard"]>(),
    [version, refresh] = useState(0),
    kind = useDialog((s) => s.kind);
  useEffect(() => {
    const c = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const r = await api("dashboard", {}, c.signal);
        set(r);
        if (r.jobs.some((j) => ["等待", "运行中"].includes(j.status)))
          timer = setTimeout(load, 1200);
      } catch (cause) {
        const e = cause instanceof Error ? cause : Error(String(cause));
        if (!c.signal.aborted) tell(e.message);
      }
    }
    load();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [version, kind]);
  async function run<A extends "job" | "run">(path: A, body: Inputs[A]) {
    await api(path, body);
    refresh((v) => v + 1);
  }
  if (!board) return <Spin />;
  return (
    <div id="tasks">
      {!logsOnly && (
        <>
          <div className="row">
            <h2>技能与自动化</h2>
            <div className="flow">
              <Button type="primary" onClick={() => modal("generate")}>
                ＋ 新建技能
              </Button>
              <Upload
                accept=".json"
                showUploadList={false}
                beforeUpload={(file) => {
                  (async () => {
                    try {
                      if (file.size > 65536) throw Error("技能文件过大");
                      const v = JSON.parse(await file.text());
                      if (
                        v.format !== "zhike-skill-1" ||
                        typeof v.name !== "string" ||
                        typeof v.plan !== "string"
                      )
                        throw Error("请选择知课导出的技能");
                      const r = await api("validateSkill", { plan: v.plan });
                      modal("skill", {
                        value: {
                          name: v.name,
                          plan: r.plan,
                          enabled: false,
                          minutes: 0,
                        },
                      });
                    } catch (cause) {
                      const e =
                        cause instanceof Error ? cause : Error(String(cause));
                      tell(e.message);
                    }
                  })();
                  return false;
                }}
              >
                <Button>导入技能</Button>
              </Upload>
              <Button onClick={() => refresh(version + 1)}>刷新进度</Button>
            </div>
          </div>
          <div className="skillCards">
            {Object.entries(board.skills).map(([name, v]) => {
              function edit(copy = false) {
                modal("skill", {
                  value: { ...v, name: copy ? name + " 副本" : name },
                  existing: !copy,
                });
              }
              return (
                <div className="line" key={name}>
                  <strong>{name}</strong>{" "}
                  <small>
                    {v.builtin ? "内置" : v.enabled ? "已启用" : "已停用"}
                    {v.minutes ? " · 每 " + v.minutes + " 分钟" : ""}
                    {v.enabled && v.minutes > 0 && v.next
                      ? " · 下次 " + fmt(v.next)
                      : ""}
                  </small>
                  <p>
                    {v.plan
                      .split("\n")
                      .map((x) => x.split(" ")[0])
                      .join(" → ")}
                  </p>
                  <div className="flow">
                    <Button
                      type="text"
                      onClick={() => {
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(
                          new Blob(
                            [
                              JSON.stringify({
                                format: "zhike-skill-1",
                                name,
                                plan: v.plan,
                              }),
                            ],
                            { type: "application/json" },
                          ),
                        );
                        a.download = name + ".json";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                      }}
                    >
                      导出
                    </Button>
                    <Button onClick={() => edit(!!v.builtin)}>
                      {v.builtin ? "复制编辑" : "编辑"}
                    </Button>
                    {!v.builtin && (
                      <Button onClick={() => edit(true)}>复制</Button>
                    )}
                    <Button
                      type="primary"
                      disabled={!v.enabled}
                      onClick={() => run("run", { name })}
                    >
                      运行
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <h3>最近任务</h3>
      <div id="jobList">
        {!board.jobs.length && "运行技能后，进度和结果会保存在这里。"}
        {board.jobs.map((j) => (
          <div className="line" key={j.id}>
            <div className="row">
              <strong>{j.name}</strong>
              <em>
                {j.status} · {j.log.length}/{j.lines.length}
              </em>
            </div>
            <small>
              {fmt(j.at)} · {j.error || j.lines[j.log.length] || ""}
            </small>
            {!!j.log.length && (
              <details>
                <summary>执行记录</summary>
                {j.log.map((l, i) => (
                  <div key={i}>
                    {fmt(l.at)} · {l.step}
                    <pre>{l.text}</pre>
                  </div>
                ))}
              </details>
            )}
            {j.status === "完成" && (
              <Button
                onClick={() =>
                  modal("skill", {
                    value: {
                      name: j.name + " 副本",
                      plan: j.lines.join("\n"),
                      enabled: false,
                    },
                  })
                }
              >
                另存为技能
              </Button>
            )}
            {j.status === "待确认" && j.token && (
              <Button onClick={() => j.token && study.review(j.token)}>
                核对并确认
              </Button>
            )}
            {j.status === "失败" && (
              <Button onClick={() => run("job", { id: j.id, op: "retry" })}>
                从失败步骤重试
              </Button>
            )}
            {["失败", "等待", "运行中", "待确认"].includes(j.status) && (
              <Button onClick={() => run("job", { id: j.id, op: "cancel" })}>
                取消后续步骤
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
function parse(plan = "") {
  return plan
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [tool, ...args] = l.split(" ");
      return [tool, args.join(" ")];
    });
}
export function SkillEditor({
  value,
  existing = false,
}: {
  value?: Partial<Skill>;
  existing?: boolean;
}) {
  const [steps, set] = useState(parse(value?.plan)),
    [goal, type] = useState(""),
    [name, rename] = useState(value?.name || ""),
    [enabled, toggle] = useState(value?.enabled !== false),
    [minutes, schedule] = useState(value?.minutes || 0),
    [busy, wait] = useState(false),
    [result, status] = useState(""),
    [job, track] = useState("");
  const tail = steps.at(-1)?.[0],
    locked = ["待办", "下载", "合并", "摘要"].includes(tail ?? ""),
    plan = steps.map((x) => x.join(" ").trim()).join("\n");
  const [choice, chooseTool] = useState("");
  const available = Object.keys(toolNames).filter(
    (k) => !parents[k] || parents[k] === tail,
  );
  const tool = available.includes(choice) ? choice : available[0];
  useEffect(() => {
    if (!job) return;
    let timer: ReturnType<typeof setTimeout>;
    const c = new AbortController();
    async function poll() {
      try {
        const j = (await api("dashboard", {}, c.signal)).jobs.find(
          (j) => j.id === job,
        );
        if (!j) return;
        status(
          j.status +
            " · " +
            (j.error || j.log.map((l) => l.step + "：" + l.text).join(" / ")),
        );
        if (["等待", "运行中"].includes(j.status))
          timer = setTimeout(poll, 1000);
      } catch (cause) {
        const e = cause instanceof Error ? cause : Error(String(cause));
        if (!c.signal.aborted) status(e.message);
      }
    }
    poll();
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [job]);
  async function generate() {
    const origin = useDialog.getState();
    wait(true);
    try {
      const draft = await api("generate", {
        q: value ? "修改以下技能：" + plan + "。修改需求：" + goal : goal,
      });
      if (useDialog.getState() !== origin) return;
      if (value) {
        set(parse(draft.plan));
        type("");
        if (!name) rename(draft.name);
      } else modal("skill", { value: draft });
    } finally {
      wait(false);
    }
  }
  async function save(mode = "") {
    if (
      mode === "delete" &&
      !(await confirmAction("删除这个技能？已创建的任务会保留。"))
    )
      return;
    const v = {
      name:
        name.trim() ||
        steps
          .map((x) => toolNames[x[0]])
          .join(" · ")
          .slice(0, 40),
      create: !existing,
      plan,
      enabled,
      minutes: locked ? 0 : minutes,
    };
    wait(true);
    try {
      if (mode === "test") {
        const j = await api("run", { ...v, test: true });
        track(j.id);
        status("正在试运行…");
      } else {
        await api("skill", { ...v, delete: mode === "delete" });
        document.getElementById("assistant-skills")
          ? closeBox()
          : modal("tasks");
      }
    } finally {
      wait(false);
    }
  }
  const prompt = (
    <>
      <Input.TextArea
        id="goal"
        rows={value ? 2 : 4}
        placeholder={
          value ? "例如：只看下周" : "例如：查未来三天未交作业，再查最新公告"
        }
        value={goal}
        onChange={(e) => type(e.target.value)}
      />
      <Button
        type="primary"
        loading={busy}
        disabled={!goal.trim()}
        onClick={generate}
      >
        {value ? "按要求修改" : "生成技能"}
      </Button>
    </>
  );
  if (!value)
    return (
      <>
        <h2>想让助手做什么？</h2>
        <p>
          {data.model === "本地规则"
            ? "未配置模型，使用本地规则生成简单组合。"
            : "由 " + data.model + " 生成步骤，核对后再保存。"}
        </p>
        {prompt}
        <Button onClick={() => modal("skill", { value: {} })}>
          从操作列表选择
        </Button>
      </>
    );
  return (
    <>
      <h2>{existing ? "编辑技能" : "核对技能"}</h2>
      <label>
        名称
        <Input
          id="skillName"
          maxLength={40}
          value={name}
          readOnly={existing}
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      <div id="skillPlan">
        {steps.map(([tool, arg], i) => {
          const opts = choices[tool];
          return (
            <div key={i} className="step flow">
              <b>
                {i + 1} · {toolNames[tool]}
              </b>
              {opts ? (
                <Select
                  popupMatchSelectWidth={false}
                  aria-label="筛选条件"
                  style={{ minWidth: 120, maxWidth: "100%" }}
                  value={arg}
                  onChange={(value) =>
                    set(steps.map((x, j) => (i === j ? [tool, value] : x)))
                  }
                  options={[
                    ...new Set([
                      arg,
                      ...opts,
                      ...(tool === "资料"
                        ? all("f").flatMap((x) => opts.map((o) => x.course + o))
                        : []),
                    ]),
                  ].map((value) => ({ value, label: value || "全部" }))}
                />
              ) : (
                <small>
                  {tool === "同步" ? "读取最新课程" : "使用上一步结果"}
                </small>
              )}
              <Button
                danger
                aria-label="删除步骤"
                onClick={() => {
                  const a = steps.slice();
                  a.splice(i, parents[steps[i + 1]?.[0]] ? 2 : 1);
                  set(a);
                }}
              >
                ×
              </Button>
            </div>
          );
        })}
        {!locked && steps.length < 12 && (
          <form
            className="flow"
            onSubmit={(e) => {
              e.preventDefault();

              set([...steps, [tool, choices[tool]?.[0] || ""]]);
            }}
          >
            <Select
              popupMatchSelectWidth={false}
              id="toolChoice"
              aria-label="选择步骤"
              value={tool}
              onChange={chooseTool}
              options={available.map((value) => ({
                value,
                label: toolNames[value],
              }))}
            />
            <Button htmlType="submit">＋ 添加一步</Button>
          </form>
        )}
      </div>
      {value?.history?.length ? (
        <Select
          placeholder="从历史版本恢复步骤…"
          style={{ width: "100%" }}
          value={undefined as number | undefined}
          options={value.history.map((v, i) => ({
            value: i,
            label:
              v.at.slice(0, 16).replace("T", " ") +
              " · " +
              v.plan.replaceAll("\n", " → "),
          }))}
          onChange={(i) => {
            set(parse(value.history?.[i]?.plan));
            toggle(false);
            schedule(0);
            status("已恢复到编辑区，保存后生效。定时运行已关闭。");
          }}
        />
      ) : null}
      {steps.length > 0 && (
        <div role="note">
          {locked
            ? "最后一步「" + tail + "」需确认，试运行会跳过。"
            : "只读步骤"}
          {steps.some(([t]) => t === "同步") ? " · 会刷新本地课程数据" : ""}
        </div>
      )}
      {data.model !== "本地规则" && prompt}
      <div className="flow">
        <Checkbox
          id="skillOn"
          checked={enabled}
          onChange={(e) => toggle(e.target.checked)}
        >
          启用
        </Checkbox>
        <Select
          popupMatchSelectWidth={false}
          id="interval"
          aria-label="执行间隔"
          disabled={locked}
          value={locked ? 0 : minutes}
          onChange={schedule}
          options={[0, 15, 60, 1440].map((value) => ({
            value,
            label: value ? "每 " + value + " 分钟" : "仅手动运行",
          }))}
        />
      </div>
      <p>试运行跳过写入。定时执行可能下载资料或调用模型。</p>
      <p role="status">{result}</p>
      <div className="flow">
        <Button
          type="primary"
          disabled={!steps.length || busy}
          onClick={() => save()}
        >
          保存
        </Button>
        <Button disabled={!steps.length || busy} onClick={() => save("test")}>
          试运行
        </Button>
        {existing && (
          <Button danger onClick={() => save("delete")}>
            删除
          </Button>
        )}
      </div>
    </>
  );
}
