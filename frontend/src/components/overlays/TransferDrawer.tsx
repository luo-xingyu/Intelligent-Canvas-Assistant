import { Drawer, Empty, Button, Progress } from "antd";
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
  const { open, rows } = useTransferStore();
  return (
    <Drawer
      title="传输队列"
      open={open}
      data-testid="transfer-drawer"
      onClose={() => useTransferStore.setState({ open: false })}
      extra={
        <Button data-testid="open-folder" onClick={() => refresh("open")}>
          打开目录
        </Button>
      }
    >
      {!rows.length && <Empty description="暂无传输任务" />}
      {rows.map((r) => (
        <section key={r.key}>
          <h3>{r.name}</h3>
          {r.status} {r.error}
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
