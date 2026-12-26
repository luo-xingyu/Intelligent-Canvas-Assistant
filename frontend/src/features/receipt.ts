export function explain(value: Record<string, unknown>) {
  const labels: Record<string, string> = {
    category: "资料类型",
    week: "周次",
    time: "北京时间",
    syncCanvas: "写入 Canvas 个人待办",
    syncedCanvas: "已同步 Canvas",
    place: "地点",
    action: "行动",
    name: "名称",
    size: "大小（字节）",
    version: "文件版本",
    folder: "目标目录",
    topic: "主题",
    rules: "要求",
    submitted_at: "提交时间",
    workflow_state: "平台状态",
    id: "标识",
  };
  return Object.entries(value)
    .filter(
      ([k, v]) =>
        !["at", "remote", "rev", "zip", "source", "url", "failedIds"].includes(
          k,
        ) && v !== "",
    )
    .map(
      ([k, v]) =>
        (labels[k] || k) +
        "：" +
        (typeof v === "boolean"
          ? v
            ? "是"
            : "否"
          : Array.isArray(v)
            ? "\n" +
              v.map((x) => (Array.isArray(x) ? x.join(" · ") : x)).join("\n")
            : v),
    )
    .join("\n");
}
