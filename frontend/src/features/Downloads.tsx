import { useEffect, useState } from "react";
import { Button, Alert } from "antd";
import { api } from "../api/endpoints";
import { useAppStore } from "../stores/useAppStore";

type Recording = {
  id: string; folder: string; name: string; kind: string;
  state: string; progress: string;
};
type Props = { compact?: boolean; count?: (n: number) => void; clear?: number };

export function Downloads({ compact = false, count, clear = 0 }: Props) {
  const profile = useAppStore(s => s.snapshot?.profile);
  const [jobs, set] = useState<Recording[]>([]);
  const [error, report] = useState("");
  const [refresh, reload] = useState(0);
  const [busy, wait] = useState(false);
  const [cleared, mark] = useState(clear);
  useEffect(() => {
    set([]);
    count?.(0);
  }, [profile, count]);
  useEffect(() => {
    const c = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const op = cleared === clear ? "jobs" : "clearJobs";
        const r = await api("school", { site: "video", op }, c.signal);
        if (c.signal.aborted) return;
        if (op === "clearJobs") mark(clear);
        const rows = r.jobs as Recording[];
        set(rows);
        count?.(rows.length);
        report("");
        if (rows.some(j => ["排队中", "下载中"].includes(j.state)))
          timer = window.setTimeout(load, 1000);
      } catch (e) {
        if (!c.signal.aborted) report((e as Error).message);
      }
    }
    void load();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [profile, count, refresh, clear, cleared]);
  async function retry(j: Recording) {
    wait(true);
    try {
      await api("school", { site: "video", op: "batch", folder: j.folder, ids: [j.id], types: [j.kind] });
      reload(n => n + 1);
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (compact && !jobs.length && !error) return null;
  return (
    <div id="schoolJobs">
      <h2>录播下载</h2>
      {!compact && <p>保存在下载目录的「课程录屏」文件夹。关闭此面板不影响下载。</p>}
      {error && <Alert type="warning" message={error} />}
      {jobs.map(j => (
        <section key={j.id + j.kind}>
          <h3>{j.name} · {j.kind}</h3>
          <div className="flow">
            {j.state} {j.progress}
            {["失败", "暂停"].includes(j.state) && (
              <Button size="small" disabled={busy || jobs.some(row => ["下载中", "排队中"].includes(row.state))}
                onClick={() => void retry(j)}>{j.state === "暂停" ? "继续" : "重试"}</Button>
            )}
          </div>
        </section>
      ))}
      {!jobs.length && !error && "暂无下载任务"}
    </div>
  );
}
