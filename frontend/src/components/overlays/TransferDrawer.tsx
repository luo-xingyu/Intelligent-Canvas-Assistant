import { bytes } from "../../features/CloudDirectory";
import {
  clearCloud,
  CloudTasks,
  useCloudCount,
} from "../../features/CloudTransfers";
import { Downloads } from "../../features/Downloads";
import {
  clearArchives,
  ArchiveTasks,
  useArchiveCount,
} from "../../features/Archive";
import { useAppStore } from "../../stores/useAppStore";
import IndexTasks from "../../features/IndexTasks";
import { Skills } from "../../features/Skills";
import { useMessages } from "../../features/workspace";
import { Segmented } from "antd";
import { useState } from "react";
import { Alert, Drawer, Empty, Button, Progress, Pagination } from "antd";
import { useTransferStore, refresh } from "../../stores/useTransferStore";
const actions = {
  pause: "暂停",
  resume: "继续",
  cancel: "取消",
  retry: "重试",
};
const allowed: Record<string, (keyof typeof actions)[]> = {
  传输中: ["pause", "cancel"],
  等待: ["pause", "cancel"],
  失败: ["retry"],
  暂停: ["resume", "cancel"],
};
export default function TransferDrawer() {
  const [view, choose] = useState("传输队列");
  const active = useMessages((s) => s.active);
  const profile = useAppStore((s) => s.snapshot?.profile);
  const cloudCount = useCloudCount();
  const archiveCount = useArchiveCount();
  const open = useAppStore((s) => s.drawer === "transfers");
  const { rows, error } = useTransferStore();
  const [page, setPage] = useState(1);
  const [videoCount, setVideoCount] = useState(0);
  const [clearVideo, clear] = useState(0);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 40)));
  const visible = rows.slice((current - 1) * 40, current * 40);
  return (
    <Drawer
      width={460}
      title={"任务中心 · " + view}
      open={open}
      data-testid="transfer-drawer"
      onClose={() => useAppStore.setState({ drawer: undefined })}
      extra={
        view === "传输队列" && (
          <>
            <Button
              type="text"
              onClick={() => {
                clearCloud();
                clearArchives();
                clear((n) => n + 1);
                void refresh("clear");
              }}
            >
              清除已完成
            </Button>
            <Button data-testid="open-folder" onClick={() => refresh("open")}>
              打开目录
            </Button>
          </>
        )
      }
    >
      <Segmented
        block
        value={view}
        onChange={choose}
        options={["传输队列", "课件索引", "AI 与技能"]}
        style={{ marginBottom: 16 }}
      />
      {open && view === "课件索引" && <IndexTasks key={profile} />}
      {open && view === "AI 与技能" && (
        <>
          {active && (
            <div className="resource">
              <span>
                {active.phase}
                <small>对话助手</small>
              </span>
              <Button onClick={() => active.controller.abort()}>
                停止生成
              </Button>
            </div>
          )}
          <Skills logsOnly />
        </>
      )}
      <div hidden={view !== "传输队列"}>
        {rows.length > 0 && (
          <div className="flow">
            <b>课程下载 · {rows.length}</b>
            {rows.some((r) => ["传输中", "等待"].includes(r.status)) && (
              <Button size="small" onClick={() => refresh("pauseAll")}>
                全部暂停
              </Button>
            )}
            {rows.some((r) => r.status === "暂停") && (
              <Button size="small" onClick={() => refresh("resumeAll")}>
                全部继续
              </Button>
            )}
            {rows.some((r) => r.status === "失败") && (
              <Button size="small" onClick={() => refresh("retryAll")}>
                重试失败项
              </Button>
            )}
          </div>
        )}
        {error && (
          <Alert
            type="warning"
            message={error}
            action={<Button onClick={() => void refresh()}>重新加载</Button>}
          />
        )}
        {open && <Downloads compact count={setVideoCount} clear={clearVideo} />}
        <CloudTasks />
        <ArchiveTasks />
        {!error &&
          !videoCount &&
          !cloudCount &&
          !archiveCount &&
          !rows.length && <Empty description="暂无文件传输" />}
        {rows.length > 40 && (
          <Pagination
            size="small"
            current={current}
            pageSize={40}
            total={rows.length}
            showSizeChanger={false}
            onChange={setPage}
            showTotal={(n) => n + " 项"}
          />
        )}
        {visible.map((r) => (
          <section key={r.key}>
            <h3>
              {r.cacheOnly ? "离线 · " : ""}
              {r.name}
            </h3>
            {r.status} {r.error}
            {r.status === "传输中" && (
              <div>
                <small>
                  {bytes(r.bytes)} / {bytes(r.total)}
                  {r.speed
                    ? " · " +
                      bytes(r.speed) +
                      "/s" +
                      (r.total > r.bytes
                        ? " · 约 " +
                          Math.ceil((r.total - r.bytes) / r.speed) +
                          " 秒"
                        : "")
                    : ""}
                </small>
              </div>
            )}
            {r.total > 0 && (
              <Progress percent={Math.round((100 * r.bytes) / r.total)} />
            )}
            {r.status === "等待" && (
              <Button onClick={() => refresh("first", r.key)}>优先下载</Button>
            )}
            {allowed[r.status]?.map((op) => (
              <Button
                key={op}
                data-testid={"transfer-" + op}
                onClick={() => refresh(op, r.key)}
              >
                {actions[op]}
              </Button>
            ))}
          </section>
        ))}
      </div>
    </Drawer>
  );
}
