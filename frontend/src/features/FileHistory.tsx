import { useEffect, useState } from "react";
import { Modal, Button, Alert, Empty } from "antd";
import type { Material } from "../types/canvas";
import { api, type FileVersion } from "../api/endpoints";
import { read } from "./workspace";
type Policy = {
  course: string;
  space: string;
  folder: string;
  layout?: string;
};
export function archiveLabel(x: Material & { cid?: string | number }) {
  const rules = Object.values<Policy>(
    read<Record<string, Policy>>("archive.policies", {}),
  ).filter((r) => r.course === String(x.cid || x.course));
  const versions = rules
    .map(
      (r) =>
        read<Record<string, string>>(
          "archive.done." +
            JSON.stringify([r.space, r.folder, r.layout || "flat"]),
          {},
        )[x.id],
    )
    .filter(Boolean);
  return versions.includes(x.id + ":" + x.rev)
    ? "已归档"
    : versions.length
      ? "归档待更新"
      : "";
}
export function FileHistory({
  file,
  close,
}: {
  file: Material;
  close: () => void;
}) {
  const [rows, set] = useState<FileVersion[]>(),
    [diff, show] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    const c = new AbortController();
    set(undefined);
    show("");
    fail("");
    api("fileHistory", { id: file.id }, c.signal)
      .then((r) => {
        if (!c.signal.aborted && "versions" in r) set(r.versions);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [file.id]);
  return (
    <Modal
      open
      onCancel={close}
      title={"版本变化 · " + file.name}
      footer={null}
    >
      <p>
        当前版本 ·{" "}
        {file.modified
          ? new Date(file.modified).toLocaleString()
          : "未标注时间"}
      </p>
      {rows?.length === 0 && <Empty description="还没有记录到版本变化" />}
      {rows?.map((x) => (
        <div className="resource" key={x.rev}>
          <span>
            {x.name}
            <small>
              {x.modified ? new Date(x.modified).toLocaleString() : "早期版本"}{" "}
              {x.size != null && Math.ceil(x.size / 1024) + " KB"}
            </small>
          </span>
          <Button
            onClick={async () => {
              fail("");
              show("正在比较…");
              try {
                const response = await api("fileHistory", {
                  id: file.id,
                  rev: x.rev,
                });
                if (!("diff" in response))
                  throw Error("版本列表已更新，请重新打开");
                show(response.diff);
              } catch (e) {
                fail(e instanceof Error ? e.message : "版本比较失败");
                show("");
              }
            }}
          >
            与当前版比较
          </Button>
        </div>
      ))}
      {error && <Alert type="warning" message={error} />}
      {diff && (
        <>
          <small>仅比较可提取的前 5000 行，最多显示 2 万字。</small>
          <pre
            style={{
              whiteSpace: "pre-wrap",
              maxHeight: "45vh",
              overflow: "auto",
            }}
          >
            {diff}
          </pre>
        </>
      )}
    </Modal>
  );
}
