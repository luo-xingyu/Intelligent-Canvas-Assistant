import type { DialogState } from "../stores/useDialog";
import type { Item, Todo as TodoInfo } from "../types/canvas";
import type { Outputs } from "../api/endpoints";
type Thread = { raw: string; title: string; at: number };
import { confirmAction } from "./confirmAction";
import GradeRules from "./GradeRules";
import GradeScenarios from "./GradeScenarios";
import { PlayLesson } from "./CampusPreview";
import { SaveButton } from "../components/common/SaveButton";
import { useEffect, useState } from "react";
import { Button, Input, Select, Modal, Checkbox } from "antd";
import {
  openCloud,
  prepare,
  show,
  review,
  newSession,
  renameSession,
  removeSession,
  dock,
  previewFile,
  jump,
  sync,
  todo,
  deleteTodo,
  gradeCalc,
  tell,
  useDialog,
  modal,
  closeBox,
  api,
  data,
  items,
  courses,
  all,
  fmt,
  read,
  write,
  explain,
  saveDirectory,
  retryExport,
  desktopMode,
  reminders,
} from "./workspace";
import { Skills, SkillEditor } from "./Skills";
import { Downloads } from "./Downloads";
import { School, UploadChoice } from "./School";
import { ServiceForm } from "./SettingsForms";
function Todo({ x, old }: { x: Item; old?: TodoInfo }) {
  const [date, set] = useState(
    (old?.time || x.time || "").replace(" ", "T").slice(0, 16),
  );
  const delta = Date.parse(date + "+08:00") - Date.now();
  function quick(days: number, minutes = 0) {
    const iso = new Date(
      Date.now() + (8 + 24 * days) * 36e5 + minutes * 60000,
    ).toISOString();
    set(
      iso.slice(0, 11) +
        (minutes ? iso.slice(11, 16) : date.slice(11, 16) || "18:00"),
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = e.currentTarget;
        if (!(delta > 0)) return tell("请选择未来的提醒时间");
        prepare("todo", [x.id], {
          time: date.replace("T", " "),
          place: f.t1.value.trim() || "未指定",
          action: f.t2.value.trim(),
          syncCanvas: !!f.toCanvas?.checked,
        });
      }}
    >
      <h2>{x.name}</h2>
      <label>
        提醒时间 · 北京时间
        <Input
          type="datetime-local"
          required
          id="t0"
          value={date}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="flow">
        <Button onClick={() => quick(0)}>今天</Button>
        <Button onClick={() => quick(1)}>明天</Button>
        <Button onClick={() => quick(0, 10)}>10 分钟后</Button>
      </div>
      <p>
        {!date
          ? "请选择日期和时间"
          : delta <= 0
            ? "时间已过，请重新选择"
            : delta > 864e5
              ? Math.floor(delta / 864e5) + " 天后"
              : Math.ceil(delta / 60000) + " 分钟后"}
      </p>
      <label>
        地点
        <Input
          name="t1"
          defaultValue={old?.place || x.place}
          placeholder="可选"
        />
      </label>
      <label>
        要做什么
        <Input name="t2" defaultValue={old?.action || x.action || x.name} />
      </label>
      {data.live ? (
        <Checkbox name="toCanvas" defaultChecked={!!old?.remote}>
          同时{old?.remote ? "更新" : "创建"} Canvas 个人待办
        </Checkbox>
      ) : (
        <small>演示模式 · 仅保存到本机</small>
      )}
      <p>
        {data.desktop?.enabled
          ? "后台到点提醒已开启，请保持服务运行。"
          : desktopMode
            ? "需要关窗后提醒，请开启后台常驻通知。"
            : reminders().notify
              ? "浏览器提醒已开启，请保持网页打开。"
              : "当前仅在网页内提醒。"}
      </p>
      <Button type="primary" htmlType="submit">
        预览待办
      </Button>
    </form>
  );
}
function LabelEditor({ ids }: { ids: string[] }) {
  const first = items[ids[0]];
  const [category, choose] = useState(
    (first?.kind === "f" ? first.category : "") || "课件",
  );
  return (
    <>
      <h2>设置本地分类</h2>
      <p>只修改已选的 {ids.length} 份资料，不修改 Canvas。</p>
      <div className="flow">
        <Select
          popupMatchSelectWidth={false}
          id="labelType"
          style={{ minWidth: 148 }}
          aria-label="分类"
          value={category}
          onChange={choose}
          options={[
            "课件",
            "讲义",
            "作业附件",
            "实验资料",
            "阅读材料",
            "试题",
            "视频",
            "其他",
          ].map((value) => ({ value, label: value }))}
        />
        <Button onClick={() => prepare("label", ids, { category })}>
          预览修改
        </Button>
      </div>
    </>
  );
}
function RuleEditor({ id }: { id: string }) {
  const [rows, set] = useState(items[id].rules || []);
  return (
    <>
      <h2>调整自查条件</h2>
      <p>
        只用于自查，不会更改老师的要求。格式示例：pdf；篇幅示例：6
        页以内。命名可填「学号_姓名.pdf」，学号和姓名会自动匹配。
      </p>
      {rows.map(([k, v, s], i) => (
        <div className="flow" key={i}>
          <Select
            popupMatchSelectWidth={false}
            aria-label="条件类型"
            style={{ minWidth: 100 }}
            value={k}
            onChange={(value) =>
              set(rows.map((r, j) => (j === i ? [value, v, s] : r)))
            }
            options={[
              ...new Set([k, "格式", "命名", "篇幅", "章节", "内容"]),
            ].map((value) => ({ value, label: value }))}
          />
          <Input
            className="grow"
            value={k === "命名" ? v.replaceAll("[.]", ".") : v}
            onChange={(e) =>
              set(
                rows.map((r, j) =>
                  j === i
                    ? [
                        k,
                        k === "命名"
                          ? e.target.value.replace(/(?<![\\[])\./g, "[.]")
                          : e.target.value,
                        s,
                      ]
                    : r,
                ),
              )
            }
          />
          <Button danger onClick={() => set(rows.filter((_, j) => i !== j))}>
            删除
          </Button>
        </div>
      ))}
      <Button onClick={() => set([...rows, ["内容", "", "手动添加"]])}>
        ＋ 添加条件
      </Button>
      <Button
        type="primary"
        disabled={rows.some((r) => !r[1].trim())}
        onClick={() => prepare("rules", [id], { rules: rows })}
      >
        预览修改
      </Button>
    </>
  );
}
function Grade({ index }: { index: number }) {
  const course = courses()[index],
    cid = Object.keys(data.courses || {}).find(
      (k) => data.courses[k] === course,
    );
  const [result, set] = useState(""),
    [official, load] = useState<Outputs["gradeGroups"]>();
  const groups = official?.weighted ? official.groups : [];
  useEffect(() => {
    if (data.live && cid)
      api("gradeGroups", { cid })
        .then(load)
        .catch(() => tell("暂时无法获取评分分组，可手动试算"));
  }, [cid]);
  return (
    <>
      <h2>{course}</h2>
      {groups.length
        ? groups.map((g) => (
            <p key={g.name}>
              {g.name} · {g.weight}%
            </p>
          ))
        : "没有可用的官方分组权重。"}
      <GradeRules
        official={official}
        course={course}
        grades={all("g").filter((x) => x.course === course)}
      />
      <GradeScenarios course={course} groups={groups} />
      <h3>目标成绩试算</h3>
      <p>按百分制估算，未计入免修、额外加分或丢弃最低分等规则。</p>
      <form
        onInput={(e) => {
          const f = e.currentTarget,
            need =
              (f.goal.value * 100 - f.score.value * f.weight.value) /
              (100 - f.weight.value);
          set(
            !f.checkValidity()
              ? ""
              : need > 100
                ? "剩余部分满分也不足以达到目标。"
                : "剩余部分平均至少 " +
                  Math.max(0, Math.ceil(need * 100) / 100) +
                  " 分。",
          );
        }}
      >
        {Object.entries({
          score: "已完成部分平均分",
          weight: "已完成部分占总评（%）",
          goal: "目标总评",
        }).map(([name, label]) => (
          <label key={name}>
            {label}
            <Input
              name={name}
              type="number"
              required
              min="0"
              max={name === "weight" ? 99.99 : 100}
              step="any"
            />
          </label>
        ))}
        <strong id="projected">{result}</strong>
      </form>
    </>
  );
}
function SessionHistory() {
  const [query, search] = useState(""),
    [editing, edit] = useState<number | null>(null),
    [name, change] = useState("");
  const term = query.trim().toLowerCase();
  const threads = read<Thread[]>("sessions")
    .map((x, i) => ({
      ...x,
      i,
      rows: (JSON.parse(x.raw).rows || []) as { text: string }[],
    }))
    .filter(
      (x) =>
        x.title.toLowerCase().includes(term) ||
        x.rows.some((r) => r.text.toLowerCase().includes(term)),
    );
  const answers = read<{ q: string; answer: string; ids: string[] }[]>(
    "answers",
  ).filter((r) => (r.q + " " + r.answer).toLowerCase().includes(term));
  return (
    <div className="historyBrowser">
      <div className="flow between">
        <h2>会话与问答</h2>
        <Button onClick={() => newSession()}>＋ 新建对话</Button>
      </div>
      <Input
        allowClear
        placeholder="搜索会话标题、问题或回答"
        value={query}
        onChange={(e) => {
          search(e.target.value);
          edit(null);
        }}
      />
      {!threads.length && !answers.length && (
        <p>
          {term
            ? "没有匹配的记录"
            : "开始另一段对话后，就能在这里找回之前的聊天。"}
        </p>
      )}
      {threads.map(({ i, title, rows, at }) => (
        <div className="line flow" key={i}>
          {editing === i ? (
            <>
              <Input
                autoFocus
                className="grow"
                aria-label="会话名称"
                maxLength={60}
                value={name}
                onChange={(e) => change(e.target.value)}
              />
              <Button
                type="primary"
                disabled={!name.trim()}
                onClick={() => {
                  renameSession(i, name);
                  edit(null);
                }}
              >
                保存
              </Button>
              <Button onClick={() => edit(null)}>取消</Button>
            </>
          ) : (
            <>
              <button className="historyTitle" onClick={() => newSession(i)}>
                <b>{title}</b>
                <small>
                  {at ? new Date(at).toLocaleDateString() + " · " : ""}
                  {rows.length} 条消息 ·{" "}
                  {
                    (
                      rows.find(
                        (r) => term && r.text.toLowerCase().includes(term),
                      ) || rows.at(-1)
                    )?.text
                  }
                </small>
              </button>
              <Button
                type="text"
                onClick={() => {
                  edit(i);
                  change(title);
                }}
              >
                重命名
              </Button>
              <Button
                type="text"
                danger
                onClick={async () => {
                  if (await confirmAction("删除会话「" + title + "」？")) {
                    edit(null);
                    removeSession(i);
                  }
                }}
              >
                删除
              </Button>
            </>
          )}
        </div>
      ))}
      {!!answers.length && (
        <>
          <div className="flow between">
            <h3>随课问答</h3>
            <Button
              type="text"
              onClick={async () => {
                if (await confirmAction("删除全部随课问答记录？")) {
                  write("answers", []);
                  modal("sessions");
                }
              }}
            >
              清空问答
            </Button>
          </div>
          {answers.map((r, i) => (
            <details key={i}>
              <summary>{r.q}</summary>
              <pre>{r.answer}</pre>
              <Button
                onClick={() => {
                  closeBox();
                  dock(r.ids, r.q);
                }}
              >
                重新提问
              </Button>
            </details>
          ))}
        </>
      )}
    </div>
  );
}
function Content({ kind, args: a }: DialogState) {
  switch (kind) {
    case "settings":
      return <ServiceForm section={a} />;
    case "upload":
      return <UploadChoice id={a} />;
    case "school":
      return <School {...a} />;
    case "jobs":
      return <Downloads />;
    case "generate":
    case "skill":
      return <SkillEditor {...a} />;
    case "tasks":
      return <Skills />;
    case "grades":
      return <Grade index={a} />;
    case "rules":
      return <RuleEditor id={a} />;
    case "todo":
      return <Todo {...a} />;
    case "delete":
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            prepare("delete", [a], {
              syncCanvas: e.currentTarget.remote.checked,
            });
          }}
        >
          <h2>删除待办</h2>
          <p>{data.todos[a]?.name}</p>
          <Checkbox name="remote">同时删除 Canvas 个人待办</Checkbox>
          <Button htmlType="submit">预览删除</Button>
        </form>
      );
    case "labels":
      return <LabelEditor ids={a} />;
    case "review":
      return (
        <>
          <h2>选择复习课程</h2>
          {courses().map((c) => (
            <Button key={c} onClick={() => review(c)}>
              {c}
            </Button>
          ))}
        </>
      );
    case "privacy":
      return (
        <>
          <h2>模型与隐私</h2>
          <p>
            当前模型：{data.model}
            。提取要求和自查会发送对应说明、附件和草稿片段；问答会发送问题、上轮标题及最多
            12 条相关课程片段。令牌保存在本机 .env，缓存和草稿保存在 data
            目录。最近 60 条对话以纯文本保存在本机，可在对话页清空。
          </p>
        </>
      );
    case "event":
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            write("events", [
              ...read("events"),
              {
                local: Date.now(),
                name: f.subject.value,
                due: f.due.value,
                course: a.course,
              },
            ]);
            closeBox();
            show(8);
          }}
        >
          <h2>添加本机日程</h2>
          <Input required name="subject" placeholder="考试或复习安排" />
          <Input
            required
            type="datetime-local"
            name="due"
            defaultValue={a.day + "T09:00"}
          />
          <Button type="primary" className="primary" htmlType="submit">
            添加
          </Button>
        </form>
      );
    case "sessions":
      return <SessionHistory />;
    case "excerpt":
      return (
        <>
          <h3>{items[a.id]?.name}</h3>
          {a.rows.map(([l, t], i) => (
            <div key={i} className={l === a.loc ? "line highlight" : "line"}>
              <strong>{l}</strong>
              <p>{t}</p>
            </div>
          ))}
          <Button
            onClick={() => {
              closeBox();
              previewFile(a.id, Number(a.loc.match(/\d+/)?.[0] || 1));
            }}
          >
            预览原件
          </Button>
        </>
      );
    case "verification":
      return (
        <>
          <h2>文件核验</h2>
          {a.length
            ? a.map((x) => (
                <p key={x.id}>
                  {x.name} · {x.verification}
                </p>
              ))
            : "未发现已缓存文件的内容变化。"}
        </>
      );
    case "receipt": {
      const { r, title, op } = a;
      return (
        <>
          <h2>
            {title} · {r.失败?.length ? "部分失败" : "完成"}
          </h2>
          <pre>{explain(r)}</pre>
          <div className="flow">
            {op === "todo" && (
              <Button
                onClick={() => {
                  closeBox();
                  show(1);
                }}
              >
                查看待办
              </Button>
            )}
            {!!r.failedIds?.length && r.zip && (
              <Button onClick={() => r.zip && retryExport(r.zip)}>
                仅重试失败项
              </Button>
            )}
            {r.zip && (
              <>
                <a href={"/zip/" + r.zip}>保存 ZIP 至本地 ↗</a>
                <Button onClick={() => r.zip && openCloud(r.zip)}>
                  上传到交大云盘
                </Button>
                {window.showDirectoryPicker && (
                  <SaveButton
                    label="选择目录并保存文件"
                    save={(report) =>
                      r.zip ? saveDirectory(r.zip, report) : Promise.resolve()
                    }
                  />
                )}
              </>
            )}
          </div>
        </>
      );
    }
    case "message":
      return <p>{a}</p>;
    default:
      return null;
  }
}
export function Dialogs() {
  const dialog = useDialog();
  const { kind, args } = dialog;
  useEffect(() => {
    if (!kind) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector(
          "[data-campus-overlay], [data-testid=confirm-prompt]",
        )
      )
        closeBox();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [kind]);
  if (kind === "lectureJump")
    return <PlayLesson {...args} onProgress={closeBox} />;
  return kind ? (
    <Modal
      open
      data-testid="action-dialog"
      centered={kind === "school"}
      width={kind === "tasks" ? 860 : kind === "school" ? 960 : 640}
      footer={null}
      onCancel={closeBox}
    >
      <div className="actionBody" key={kind}>
        <Content {...dialog} />
        <Button onClick={closeBox}>关闭</Button>
      </div>
    </Modal>
  ) : null;
}
function Source({ x }: { x: Item }) {
  return x.url?.startsWith("https://") ? (
    <a href={x.url} target="_blank" rel="noreferrer">
      Canvas 原文 ↗
    </a>
  ) : (
    <Button onClick={() => jump(x.id)}>查看原文</Button>
  );
}
export function Updates() {
  return (
    <div className="split">
      <section className="sheet">
        <h2>课程动态</h2>
        {!data.live && (
          <Button onClick={() => sync(true)}>模拟公告与评分更新</Button>
        )}
        {!data.news.length && <p>暂无课程动态</p>}
        {data.news.map((n, i) => {
          const x = items[n.id];
          return (
            x && (
              <article className="line" key={i}>
                <small>
                  {x.course} · {x.kind === "g" ? "评分" : "公告"} · {fmt(n.at)}
                </small>
                <h3>{x.name}</h3>
                {Object.entries(n.changes || {}).map(([k, [a, b]]) => (
                  <p key={k}>
                    {k}：{a || "空"} → {b || "空"}
                  </p>
                ))}
                {n.before && !Object.keys(n.changes || {}).length && (
                  <del>{n.before}</del>
                )}
                <pre>{n.body}</pre>
                {x.error}
                <div className="flow">
                  <Source x={x} />
                  {x.kind === "n" && n.body === x.body && (
                    <Button onClick={() => todo(x.id)}>
                      {data.todos[x.id] ? "更新待办" : "设置待办"}
                    </Button>
                  )}
                </div>
              </article>
            )
          );
        })}
      </section>
      <section className="sheet panel">
        <h2>我的待办</h2>
        {Object.values(data.todos).map((t) => (
          <div key={t.id} className="line">
            <strong>{t.name}</strong>
            <p>
              {t.time} · {t.place}
            </p>
            {t.action}
            <p>{t.syncedCanvas ? "已同步 Canvas" : "仅本机"}</p>
            <div className="flow">
              {items[t.source] && <Source x={items[t.source]} />}
              <Button onClick={() => todo(t.source)}>修改时间与同步</Button>
              <Button onClick={() => deleteTodo(t.source)}>删除</Button>
            </div>
          </div>
        ))}
        {!Object.keys(data.todos).length && "从公告中添加第一条待办。"}
      </section>
    </div>
  );
}
export function Grades() {
  return all("g").length
    ? courses().map((c, i) => {
        const rows = all("g").filter((x) => x.course === c);
        return rows.length ? (
          <section key={c} className="sheet">
            <div className="row">
              <h2>{c}</h2>
              <Button onClick={() => gradeCalc(i)}>评分规则与试算</Button>
            </div>
            {rows.map((x) => (
              <div className="line" key={x.id}>
                <strong>
                  {x.name} · {(x.body ?? "").split("\n")[0]}{" "}
                  {x.possible != null ? "/ " + x.possible : ""}{" "}
                  {x.late ? "迟交" : ""}
                </strong>
                <p>
                  {x.feedback || (x.body ?? "").split("\n").slice(1).join(" ")}
                </p>
                <div className="flow">
                  <Button
                    onClick={() =>
                      dock([x.id], "根据老师反馈给出下一步修改建议")
                    }
                  >
                    分析反馈
                  </Button>
                  <Source x={x} />
                </div>
              </div>
            ))}
          </section>
        ) : null;
      })
    : "暂无已公布的成绩";
}
