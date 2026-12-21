import { confirmAction } from "./confirmAction";
import { useEffect, useState } from "react";
import { Button, Checkbox, Popover, Select, Tag } from "antd";
import { create } from "zustand";
import { api } from "../api/endpoints";
import { useAppStore } from "../stores/useAppStore";
import { read, write, tell } from "./workspace";

const useJobs = create(() => ({ jobs: [] }));
const courseOf = (x) => String(x.cid || x.course);
const current = () => useAppStore.getState().snapshot;
const revision = (x) => x.id + ":" + x.rev;
const policyKey = "archive.policies";
function files(course, types) {
  return Object.values(current().items).filter(
    (x) =>
      x.kind === "f" && !x.unavailable &&
      courseOf(x) === course &&
      (!types || types.includes(x.category || "其他")),
  );
}
function configure(id, value) {
  const rules = read(policyKey, {});
  if (value) rules[id] = value;
  else delete rules[id];
  write(policyKey, rules);
}
export function unbind(space, course) {
  const id = JSON.stringify([space, course]);
  configure(id);
  for (const j of useJobs.getState().jobs)
    if (j.policy === id && ["等待", "暂停", "失败"].includes(j.status))
      patch(j, { status: "已取消" });
}
function patch(job, changes) {
  useJobs.setState((s) => ({
    jobs: s.jobs.map((x) => (x.key === job.key ? { ...x, ...changes } : x)),
  }));
}
let running = false;
async function processJobs() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const job = useJobs.getState().jobs.find((j) => j.status === "等待");
      if (!job) break;
      patch(job, { status: "上传中", error: "" });
      try {
        const x = current().items[job.id];
        if (
          current().profile !== job.profile ||
          !x ||
          revision(x) !== job.rev ||
          read(job.space + ".bindings", {})[job.course] !== job.folder
        )
          throw Error("资料或绑定已变更，请重新选择");
        const state = await api("school", { site: "pan", op: "status" });
        if ("pan." + state.space !== job.space)
          throw Error("请登录原交大云盘账号后重试");
        await api("school", {
          site: "pan",
          op: "upload",
          id: x.id,
          folder: job.folder,
          confirm: true,
          layout: job.layout,
          incremental: true,
          expectedProfile: job.profile,
          expectedSpace: state.space,
          expectedRev: x.rev,
        });
        if (current().profile === job.profile)
          write(job.record, { ...read(job.record, {}), [job.id]: job.rev });
        patch(job, { status: "已归档" });
      } catch (e) {
        patch(job, { status: "失败", error: e.message });
        tell(job.name + " 归档失败，请查看传输队列");
      }
    }
  } finally {
    running = false;
  }
}
function pending(rule) {
  const record =
    "archive.done." +
    JSON.stringify([rule.space, rule.folder, rule.layout || "flat"]);
  const saved = read(record, {});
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
      profile: current().profile,
      id: x.id,
      rev: revision(x),
      name: x.name,
      status: "等待",
      key: JSON.stringify([current().profile, record, revision(x)]),
    }));
}
function queue(rule) {
  const jobs = useJobs.getState().jobs;
  const next = pending(rule).filter(
    (j) =>
      !jobs.some(
        (x) => x.key === j.key && !["已取消", "已归档"].includes(x.status),
      ),
  );
  useJobs.setState({
    jobs: [...jobs.filter((j) => !next.some((n) => n.key === j.key)), ...next],
  });
  void processJobs();
  return next.length;
}
export function ArchiveSettings({ space, course, folder }) {
  const policy = JSON.stringify([space, course]);
  const types = [
    ...new Set(
      Object.values(current().items)
        .filter((x) => x.kind === "f" && courseOf(x) === course)
        .map((x) => x.category || "其他"),
    ),
  ];
  const [rule, set] = useState(
    () =>
      read(policyKey, {})[policy] || {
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
    configure(policy, next);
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
          <Checkbox.Group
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
              const n = queue({ ...rule, ignore: [] });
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
    const key = "archive.pending";
    const existing = useJobs
      .getState()
      .jobs.filter((j) => j.profile === snapshot.profile);
    const restored = read(key)
      .filter(
        (j) =>
          j.profile === snapshot.profile &&
          !existing.some((x) => x.key === j.key),
      )
      .map((j) => ({ ...j, status: "暂停" }));
    useJobs.setState({ jobs: [...existing, ...restored] });
    const unsubscribe = useJobs.subscribe(({ jobs }) => {
      if (current()?.profile !== snapshot.profile) return;
      try {
        write(
          key,
          jobs
            .filter(
              (j) =>
                j.profile === snapshot.profile &&
                !["已归档", "已取消"].includes(j.status),
            )
            .map(({ ignore, ...j }) => j),
        );
      } catch {
        tell("无法保存归档队列，请检查本机空间");
      }
    });
    let active = true;
    async function scan() {
      const rules = Object.values(read(policyKey, {})).filter(
        (r) => r.mode !== "手动",
      );
      if (!rules.length) return;
      const state = await api("school", { site: "pan", op: "status" });
      if (!active) return;
      for (const r of rules) {
        if (
          "pan." + state.space !== r.space ||
          read(r.space + ".bindings", {})[r.course] !== r.folder
        )
          continue;
        const list = pending(r);
        if (!list.length) continue;
        if (r.mode === "自动") queue(r);
        else {
          tell(
            current().items[list[0].id].course +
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
    check();
    const timer = setInterval(check, 60000);
    return () => {
      unsubscribe();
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
            {["等待", "暂停", "失败"].includes(j.status) && (
              <>
                <Button
                  type="link"
                  onClick={() => {
                    patch(j, { status: j.status === "等待" ? "暂停" : "等待" });
                    void processJobs();
                  }}
                >
                  {j.status === "等待"
                    ? "暂停"
                    : j.status === "失败"
                      ? "重试"
                      : "继续"}
                </Button>
                <Button
                  type="text"
                  onClick={() => patch(j, { status: "已取消" })}
                >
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
  useJobs.setState((s) => ({
    jobs: s.jobs.filter((j) => !["已归档", "已取消"].includes(j.status)),
  }));
}

export function archiveCourse(space, course, folder, items, auto, scan) {
  const key = space + ".bindings";
  write(key, { ...read(key, {}), [course]: folder });
  const policy = JSON.stringify([space, course]);
  const previous = read(policyKey, {})[policy];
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
  if (auto || !previous) configure(policy, rule);
  if (scan)
    write("archive.done." + JSON.stringify([space, folder, rule.layout]), {});
  return queue(rule);
}
