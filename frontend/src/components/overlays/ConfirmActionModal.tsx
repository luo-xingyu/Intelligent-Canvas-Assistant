import { Modal } from "antd";
import { set, useAppStore } from "../../stores/useAppStore";
import { useState } from "react";
export default function ConfirmActionModal() {
  const r = useAppStore((s) => s.review),
    [busy, wait] = useState(false);
  if (!r) return null;
  const close = () => set({ review: undefined });
  return (
    <Modal
      open
      title={"确认" + r.title}
      data-testid="confirm-action"
      okText="确认执行"
      cancelText="取消操作"
      okButtonProps={{ disabled: r.blocked }}
      confirmLoading={busy}
      onCancel={() => {
        if (!busy) {
          close();
          void r.cancel();
        }
      }}
      onOk={async () => {
        if (busy || r.blocked) return;
        wait(true);
        try {
          await r.execute({ disabled: false });
          close();
        } finally {
          wait(false);
        }
      }}
    >
      {r.objects.map((x, i) => (
        <div key={i}>{x}</div>
      ))}
      <pre>{r.details}</pre>
      {r.previous && (
        <p>
          已有待办：{r.previous.time} {r.previous.place} {r.previous.action}
        </p>
      )}
      {r.submit && (
        <strong>
          {r.blocked
            ? "只读预览 · 真实提交已关闭，不会上传文件。"
            : r.live
              ? "将上传到真实课程，可能产生新提交记录。"
              : "仅模拟提交。"}
        </strong>
      )}
    </Modal>
  );
}
