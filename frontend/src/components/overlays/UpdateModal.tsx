import { Modal, Button } from "antd";
import { useState } from "react";
import { set, useAppStore } from "../../stores/useAppStore";
import { api } from "../../api/endpoints";
export default function UpdateModal() {
  const r = useAppStore((s) => s.release),
    [busy, wait] = useState(false);
  if (!r) return null;
  return (
    <Modal
      open
      title={r.message}
      data-testid="update-modal"
      onCancel={() => {
        if (!busy) set({ release: undefined });
      }}
      footer={null}
    >
      {r.file && (
        <p>
          {r.file} · 安装前请保存工作。
          <Button
            loading={busy}
            data-testid="install"
            onClick={async () => {
              wait(true);
              try {
                const result = await api("release", {
                  install: r.version,
                });
                set({
                  release: { version: r.version, message: result.message },
                });
              } finally {
                wait(false);
              }
            }}
          >
            {busy ? "正在下载和校验" : "下载并安装"}
          </Button>
        </p>
      )}
      <a
        href="https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases"
        target="_blank"
        rel="noreferrer"
      >
        前往 GitHub Releases 手动下载 ↗
      </a>
    </Modal>
  );
}
