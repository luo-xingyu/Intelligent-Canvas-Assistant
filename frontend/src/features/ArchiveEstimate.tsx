import { Alert } from "antd";
import { read } from "./workspace";
import type { Material } from "../types/canvas";
export function ArchiveEstimate({
  files,
  free,
  scan,
  space,
  bindings,
}: {
  files: Material[];
  free?: number;
  scan: boolean;
  space: string;
  bindings: Record<string, string>;
}) {
  const rules = read<Record<string, { layout?: string }>>(
    "archive.policies",
    {},
  );
  const receipts = new Map<string, Record<string, string>>();
  const counts = { added: 0, updated: 0, same: 0 };
  let size = 0,
    unknown = 0;
  for (const f of files) {
    const course = String(f.cid || f.course),
      folder = bindings[course];
    const layout = rules[JSON.stringify([space, course])]?.layout || "tree";
    const key = "archive.done." + JSON.stringify([space, folder, layout]);
    if (!receipts.has(key))
      receipts.set(key, folder === undefined ? {} : read(key, {}));
    const rev = receipts.get(key)?.[f.id];
    if (rev === f.id + ":" + f.rev) {
      counts.same++;
      continue;
    }
    if (rev) counts.updated++;
    else counts.added++;
    if (f.size == null) unknown++;
    else size += f.size;
  }
  const low = free != null && size > free;
  return (
    <Alert
      type={low ? "warning" : "info"}
      message={
        scan
          ? "将逐份核对云端内容"
          : `预计新增 ${counts.added} · 更新 ${counts.updated} · 跳过 ${counts.same}`
      }
      description={
        <>
          {!scan && (
            <>
              按本机归档记录估算 {(size / 1048576).toFixed(1)} MB
              {unknown ? "（另有 " + unknown + " 份大小未知）" : ""}。
            </>
          )}
          {free != null && <>可用 {(free / 1073741824).toFixed(2)} GB。</>}
          {low && "空间可能不足，请检查后再归档。"}
        </>
      }
    />
  );
}
