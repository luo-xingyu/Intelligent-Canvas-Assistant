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
import {useState} from "react";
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
      title="传输队列"
      open={open}
      data-testid="transfer-drawer"
      onClose={() => useAppStore.setState({ drawer: undefined })}
      extra={
        <>
          <Button
            type="text"
            onClick={() => {
              clearCloud();
              clearArchives();
              clear(n => n + 1);
              void refresh("clear");
            }}
          >
            清除已完成
          </Button>
          <Button data-testid="open-folder" onClick={() => refresh("open")}>
            打开目录
          </Button>
        </>
      }
    >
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
      {!error && !videoCount && !cloudCount && !archiveCount && !rows.length && (
        <Empty description="暂无文件传输" />
      )}
      {rows.length > 40 && (
        <Pagination size="small" current={current} pageSize={40} total={rows.length}
          showSizeChanger={false} onChange={setPage} showTotal={n => n + " 项"} />
      )}
      {visible.map((r) => (
        <section key={r.key}>
          <h3>{r.name}</h3>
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
    </Drawer>
  );
}
