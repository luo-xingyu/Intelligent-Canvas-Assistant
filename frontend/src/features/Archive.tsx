import { confirmAction } from "./confirmAction";
import { useEffect, useState } from "react";
import { Button, Checkbox, Popover, Select, Tag } from "antd";
import { create } from "zustand";
import type { Material } from "../types/canvas";
import { api, type ArchiveJob } from "../api/endpoints";
import { useAppStore } from "../stores/useAppStore";
import { read, write, tell } from "./workspace";

type Binding = { course: string; space: string; folder: string };
type Rule = Binding & {
  policy: string;
  types: string[];
  mode: string;
  ignore: string[];
  allTypes?: boolean;
  managed?: boolean;
  layout?: string;
};
const useJobs = create<{ jobs: ArchiveJob[] }>(() => ({ jobs: [] }));
const courseOf = (x: Material) => String(x.cid || x.course);
const current = () => useAppStore.getState().snapshot;
const revision = (x: Material) => x.id + ":" + x.rev;
const policyKey = "archive.policies";
function files(course: string, types: string[] | null) {
  return Object.values(current()?.items ?? {}).filter(
    (x): x is Material =>
      x.kind === "f" &&
      !x.unavailable &&
      courseOf(x) === course &&
      (!types || types.includes(x.category || "其他")),
  );
}
function configure(id: string, value?: Rule) {
  const rules = read<Record<string, Rule>>(policyKey, {});
  if (value) rules[id] = value;
  else delete rules[id];
  write(policyKey, rules);
}
let sequence = 0;
async function send(op: string, params: Record<string, unknown> = {}) {
  const profile = current()?.profile;
  if (!profile) throw Error("请先连接 Canvas");
  const ticket = ++sequence;
  const response = await api("archive", { op, profile, ...params });
  if (current()?.profile !== profile) throw Error("账号已切换");
  if (ticket === sequence) {
    for (const [k, v] of Object.entries(response.done))
      write(k, { ...read(k, {}), ...v });
    useJobs.setState({ jobs: response.jobs });
  }
  return response.count;
}
export async function unbind(space: string, course: string) {
  const policy = JSON.stringify([space, course]);
  await send("configure", {
    rule: { policy, space, course, folder: "" },
    confirm: true,
  });
  configure(policy);
}
function change(job: ArchiveJob, status: string) {
  void send(status, { key: job.key }).catch((e) => tell(e.message));
}
function pending(rule: Rule) {
  const record =
    "archive.done." +
    JSON.stringify([rule.space, rule.folder, rule.layout || "flat"]);
  const saved = read<Record<string, string>>(record, {});
  return files(rule.course, rule.allTypes ? null : rule.types)
    .filter(
      (x) =>
        x.rev &&
        saved[x.id] !== revision(x) &&
        !rule.ignore.includes(revision(x)),
    )
    .map((x) => ({
      ...rule,
      record,
      profile: current()?.profile,
      id: x.id,
      rev: revision(x),
      name: x.name,
      status: "等待",
      key: JSON.stringify([current()?.profile, record, revision(x)]),
    }));
}
async function queue(rule: Rule, scan = false) {
  const record =
    "archive.done." +
    JSON.stringify([rule.space, rule.folder, rule.layout || "flat"]);
  return send("enqueue", {
    rule,
    confirm: true,
    scan,
    saved: read<Record<string, string>>(record, {}),
  });
}
export function ArchiveSettings({ space, course, folder }: Binding) {
  const policy = JSON.stringify([space, course]);
  const types = [
    ...new Set(
      Object.values(current()?.items ?? {})
        .filter((x): x is Material => x.kind === "f" && courseOf(x) === course)
        .map((x) => x.category || "其他"),
    ),
  ];
  const [rule, set] = useState<Rule>(
    () =>
      read<Record<string, Rule>>(policyKey, {})[policy] || {
        policy,
        course,
        folder,
        space,
        types,
        mode: "手动",
        ignore: [],
      },
  );
  const [open, show] = useState(false);
  useJobs((s) => s.jobs);
  const count = pending({ ...rule, ignore: [] }).length;
  async function save() {
    if (
      rule.mode === "自动" &&
      !(await confirmAction(
        "今后将本课程新增和更新的所选资料自动上传到个人空间 /" +
          folder +
          "。同名保留新版本，确认拥有上传权限？",
      ))
    )
      return;
    const next = { ...rule, ignore: files(course, rule.types).map(revision) };
    await send("configure", { rule: next, confirm: true });
    configure(policy, { ...next, managed: true });
    set(next);
    show(false);
    tell("已保存归档设置");
  }
  return (
    <Popover
      open={open}
      onOpenChange={show}
      trigger="click"
      title="课程资料归档"
      content={
        <div className="stack" style={{ width: 290 }}>
          <span style={{ overflowWrap: "anywhere" }}>个人空间 /{folder}</span>
          <Checkbox.Group<string>
            options={types}
            value={rule.types}
            onChange={(types) => set({ ...rule, types, allTypes: false })}
          />
          <Select
            aria-label="归档目录结构"
            value={rule.layout || "flat"}
            onChange={(layout) => set({ ...rule, layout })}
            options={[
              { label: "全部放在当前目录", value: "flat" },
              { label: "保留 Canvas 文件夹", value: "tree" },
              { label: "按资料类型建文件夹", value: "type" },
            ]}
          />
          <Select
            value={rule.mode}
            onChange={(mode) => set({ ...rule, mode })}
            options={[
              { value: "手动", label: "仅手动归档" },
              { value: "提醒", label: "发现新增或更新时提醒" },
              { value: "自动", label: "自动归档新增和更新" },
            ]}
          />
          <small>
            知课运行并登录云盘时生效。仅向云盘添加文件，不覆盖或删除旧版。
          </small>
          <Button onClick={save} disabled={!rule.types.length}>
            保存后续归档方式
          </Button>
          <Button
            type="primary"
            disabled={!count}
            onClick={async () => {
              if (
                !(await confirmAction(
                  "将 " +
                    count +
                    " 份未归档资料上传至 /" +
                    folder +
                    "？同名文件将保留两个版本。",
                ))
              )
                return;
              const n = await queue({ ...rule, ignore: [] });
              tell(n ? n + " 份资料已加入传输队列" : "请在传输队列查看或重试");
              show(false);
            }}
          >
            立即归档未保存资料（{count}）
          </Button>
        </div>
      }
    >
      <Button>归档设置</Button>
    </Popover>
  );
}
export function ArchiveMonitor() {
  const snapshot = useAppStore((s) => s.snapshot);
  useEffect(() => {
    if (!snapshot || snapshot.offline) return;
    const legacy = read("archive.pending", []);
    if (legacy.length) {
      awaitMigration().catch((e) => tell(e.message));
    }
    async function awaitMigration() {
      await send("import", { jobs: legacy });
      if (current()?.profile === snapshot?.profile)
        write("archive.pending", []);
    }
    let active = true;
    async function scan() {
      const rules = Object.values(
        read<Record<string, Rule>>(policyKey, {}),
      ).filter((r) => r.mode !== "手动");
      if (!rules.length) return;
      const state = await api("school", { site: "pan", op: "status" });
      if (!active) return;
      for (const r of rules) {
        if (
          "pan." + state.space !== r.space ||
          read<Record<string, string>>(r.space + ".bindings", {})[r.course] !==
            r.folder
        )
          continue;
        const list = pending(r);

        if (r.mode === "自动") {
          if (!r.managed) {
            await send("configure", {
              rule: r,
              confirm: true,
              legacy: true,
              saved: read(
                "archive.done." +
                  JSON.stringify([r.space, r.folder, r.layout || "flat"]),
                {},
              ),
            });
            configure(r.policy, { ...r, managed: true });
          }
        } else if (list.length) {
          tell(
            (current()?.items ?? {})[list[0].id].course +
              " 有 " +
              list.length +
              " 份资料可归档，请打开课程云盘",
          );
          configure(r.policy, {
            ...r,
            ignore: [...r.ignore, ...list.map((j) => j.rev)],
          });
        }
      }
    }
    const check = () => scan().catch(() => {});
    let poll: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      try {
        await send("list");
      } catch (e) {
        if (active) tell(e instanceof Error ? e.message : "无法读取归档任务");
      }
      if (active)
        poll = setTimeout(
          refresh,
          useJobs
            .getState()
            .jobs.some((j) => ["等待", "上传中"].includes(j.status))
            ? 2000
            : 15000,
        );
    }
    void refresh();
    check();
    const timer = setInterval(check, 60000);
    return () => {
      clearTimeout(poll);
      active = false;
      clearInterval(timer);
    };
  }, [snapshot]);
  return null;
}
export function ArchiveTasks() {
  const jobs = useJobs((s) => s.jobs);
  return (
    <>
      {jobs.map((j) => (
        <section key={j.key}>
          <h3>{j.name}</h3>
          <small>交大云盘 /{j.folder}</small>
          <div>
            <Tag>{j.status}</Tag>
            {j.error}
            {["等待", "暂停", "失败", "等待登录"].includes(j.status) && (
              <>
                <Button
                  type="link"
                  onClick={() => {
                    change(j, j.status === "等待" ? "暂停" : "等待");
                  }}
                >
                  {j.status === "等待"
                    ? "暂停"
                    : j.status === "失败"
                      ? "重试"
                      : "继续"}
                </Button>
                <Button type="text" onClick={() => change(j, "已取消")}>
                  取消
                </Button>
              </>
            )}
          </div>
        </section>
      ))}
    </>
  );
}
export const useArchiveCount = () => useJobs((s) => s.jobs.length);

export const useActiveArchives = () =>
  useJobs(
    (s) => s.jobs.filter((j) => ["等待", "上传中"].includes(j.status)).length,
  );
export function clearArchives() {
  void send("clear").catch((e) => tell(e.message));
}

export async function archiveCourse(
  space: string,
  course: string,
  folder: string,
  items: Material[],
  auto: boolean,
  scan: boolean,
) {
  const key = space + ".bindings";

  const policy = JSON.stringify([space, course]);
  const previous = read<Record<string, Rule>>(policyKey, {})[policy];
  const rule = {
    policy,
    space,
    course,
    folder,
    layout: previous?.layout || "tree",
    types: [...new Set(items.map((x) => x.category || "其他"))],
    mode: auto ? "自动" : "手动",
    ignore: [],
    allTypes: true,
  };
  if (auto || !previous) {
    await send("configure", {
      rule,
      confirm: true,
      saved: read(
        "archive.done." + JSON.stringify([space, folder, rule.layout]),
        {},
      ),
    });
    configure(policy, { ...rule, managed: true });
  }
  write(key, { ...read(key, {}), [course]: folder });
  if (scan)
    write("archive.done." + JSON.stringify([space, folder, rule.layout]), {});
  return queue(rule, scan);
}
