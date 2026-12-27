import { useState, useEffect } from "react";
import { Button, Input, Alert, Modal, Empty } from "antd";
import { Folder, ArrowUp } from "lucide-react";
import { pan } from "./CampusPreview";

type Entry = { id: string; name: string; folder: boolean; error?: string };
type Props = {
  action: "重命名" | "复制" | "移动";
  entries: Entry[];
  folder: string;
  space: string;
  close: (changed: boolean) => void;
  finish: (dir: string) => void;
};
export default function Organize({
  action,
  entries,
  folder,
  space,
  close,
  finish,
}: Props) {
  const [name, rename] = useState(entries[0].name),
    [dir, go] = useState(folder),
    [folders, update] = useState<Entry[]>([]),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [remaining, set] = useState(entries);
  useEffect(() => {
    if (action === "重命名") return;
    const c = new AbortController();
    update([]);
    fail("");
    pan("list", { folder: dir }, c.signal)
      .then((r) =>
        update(
          (r.rows as Entry[]).filter(
            (x) => x.folder && !entries.some((y) => y.id === x.id),
          ),
        ),
      )
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [dir, action, entries]);
  async function confirm() {
    wait(true);
    fail("");
    const rest = [];
    for (const row of remaining) {
      const destination = [
        dir,
        remaining.length === 1 && entries.length === 1 ? name.trim() : row.name,
      ]
        .filter(Boolean)
        .join("/");
      try {
        await pan(action === "复制" ? "copy" : "move", {
          path: row.id,
          destination,
          directory: row.folder,
          expectedSpace: space.slice(4),
          confirm: true,
        });
      } catch (e) {
        rest.push({
          ...row,
          error: e instanceof Error ? e.message : "操作失败",
        });
      }
    }
    wait(false);
    if (!rest.length) finish(dir);
    else {
      set(rest);
      fail(rest.map((x) => x.name + "：" + x.error).join("；"));
    }
  }
  return (
    <Modal
      open
      title={
        action +
        " · " +
        (entries.length === 1 ? entries[0].name : remaining.length + " 项")
      }
      okText={"确认" + action}
      cancelText="取消"
      onCancel={() => !busy && close(remaining.length !== entries.length)}
      confirmLoading={busy}
      onOk={confirm}
      okButtonProps={{
        disabled:
          !name.trim() ||
          (dir === folder &&
            (entries.length > 1 || name.trim() === entries[0].name)),
      }}
      maskClosable={false}
    >
      <div data-campus-overlay className="stack">
        {action !== "重命名" && (
          <>
            <div className="flow">
              <Button
                aria-label="返回父目录"
                disabled={!dir || busy}
                icon={<ArrowUp size={16} />}
                onClick={() => go(dir.split("/").slice(0, -1).join("/"))}
              />
              个人空间 /{dir}
            </div>
            <div style={{ maxHeight: "34vh", overflowY: "auto" }}>
              {folders.map((f) => (
                <Button
                  block
                  style={{ justifyContent: "flex-start" }}
                  type="text"
                  disabled={busy}
                  key={f.id}
                  icon={<Folder size={16} />}
                  onClick={() => go(f.id)}
                >
                  {f.name}
                </Button>
              ))}
              {!folders.length && (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="没有子文件夹"
                />
              )}
            </div>
          </>
        )}
        {entries.length === 1 && (
          <Input
            aria-label="目标名称"
            disabled={busy}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        )}
        <small>
          同名文件不覆盖。
          {action !== "复制" && entries[0].folder
            ? "移动后请检查课程目录绑定。"
            : ""}
        </small>
        {error && <Alert type="error" message={error} />}
      </div>
    </Modal>
  );
}
