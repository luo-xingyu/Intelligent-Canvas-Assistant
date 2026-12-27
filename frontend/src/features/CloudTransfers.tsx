import {
  journal,
  type TransferRecord,
  type TransferResult,
} from "./TransferJournal";
import { create } from "zustand";
import { Button, Tag } from "antd";
import { useAppStore } from "../stores/useAppStore";
import { request } from "../api/client";
import { pan } from "./CampusPreview";
import { tell } from "./workspace";
const useCloud = create<{ rows: TransferRecord[] }>(() => ({ rows: [] }));
const profile = () => useAppStore.getState().snapshot?.profile;
function change(job: TransferRecord, update: Partial<TransferRecord>) {
  Object.assign(job, update);
  if (!job.file) journal(job).catch(() => tell("清理传输记录失败"));
  useCloud.setState((s) => ({ rows: [...s.rows] }));
}
let running = false;
journal()
  .then((rows) =>
    useCloud.setState((s) => ({
      rows: [
        ...rows.map((job) => ({
          ...job,
          status: "暂停",
          error: job.upload
            ? "上次上传中断，请核对目标目录后继续。"
            : "上次下载中断，可继续下载。",
        })),
        ...s.rows,
      ],
    })),
  )
  .catch(() => tell("无法读取传输记录，请检查本机存储空间"));
async function run() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const job = useCloud.getState().rows.find((j) => j.status === "等待");
      if (!job) break;
      change(job, { status: "传输中", error: "" });
      try {
        const state = await pan("status");
        if (job.profile !== profile() || "pan." + state.space !== job.space)
          throw Error("请先切回原账号");
        let dest = "";
        if (job.upload) {
          if (!(job.file instanceof File)) throw Error("请重新选择上传文件");
          const data = new FormData();
          data.append("folder", job.folder);
          data.append("confirm", "yes");
          data.append("expectedSpace", String(state.space));
          data.append("file", job.file);
          await request("panUpload", data);
        } else {
          if (!job.file || !("id" in job.file))
            throw Error("请重新选择下载文件");
          const r = await pan("download", {
            path: job.file.id,
            resume: job.key,
            confirm: true,
            expectedSpace: state.space,
          });
          dest = String(r.folder ?? "");
        }
        change(job, { status: "已完成", file: null, dest });
        job.resolve?.({ dest });
      } catch (e) {
        const error = e instanceof Error ? e.message : "传输失败";
        change(job, { status: "失败", error });
        job.resolve?.({ error: job.name + "：" + error });
        tell(job.name + " 传输失败，可在传输队列中重试");
      }
      job.resolve = null;
    }
  } finally {
    running = false;
  }
}
export async function transferBatch(
  files: (File | { name: string; id: string })[],
  upload: boolean,
  space: string,
  folder: string,
) {
  const owner = profile();
  if (!owner) throw Error("请先连接 Canvas");
  const jobs: TransferRecord[] = files.map((file) => ({
    key: crypto.randomUUID(),
    profile: owner,
    name: file.name,
    file,
    upload,
    space,
    folder,
    status: "等待",
  }));
  await Promise.all(
    jobs.map(async (j) => {
      try {
        await journal(j);
      } catch {
        tell(j.name + " 无法缓存，关闭窗口后需重新选择文件");
      }
    }),
  );
  const done = Promise.all(
    jobs.map(
      (j) => new Promise<TransferResult>((resolve) => (j.resolve = resolve)),
    ),
  );
  useCloud.setState((s) => ({ rows: [...s.rows, ...jobs] }));
  void run();
  return done;
}
export function CloudTasks() {
  const rows = useCloud((s) => s.rows);
  return rows
    .filter((j) => j.profile === profile())
    .map((j) => (
      <section key={j.key}>
        <h3 style={{ overflowWrap: "anywhere" }}>{j.name}</h3>
        <small>
          {j.upload
            ? "本机 → 交大云盘 /" + j.folder
            : "交大云盘 → " + (j.dest || "本机")}
        </small>
        <div>
          <Tag>{j.status}</Tag>
          {j.error}
          {["失败", "暂停", "等待"].includes(j.status) && (
            <>
              <Button
                type="link"
                onClick={() => {
                  change(j, { status: j.status === "等待" ? "暂停" : "等待" });
                  void run();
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
                onClick={() => {
                  change(j, { status: "已取消", file: null });
                  j.resolve?.({ error: j.name + "：已取消" });
                  j.resolve = null;
                }}
              >
                取消
              </Button>
            </>
          )}
        </div>
      </section>
    ));
}
export const useCloudCount = () =>
  useCloud((s) => s.rows.filter((j) => j.profile === profile()).length);

export const useActiveCloud = () =>
  useCloud(
    (s) =>
      s.rows.filter(
        (j) => j.profile === profile() && ["等待", "传输中"].includes(j.status),
      ).length,
  );
export function clearCloud() {
  useCloud.setState((s) => ({
    rows: s.rows.filter(
      (j) =>
        j.profile !== profile() || !["已完成", "已取消"].includes(j.status),
    ),
  }));
}
