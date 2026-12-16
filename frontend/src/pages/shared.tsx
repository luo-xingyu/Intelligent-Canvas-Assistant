import { Tag } from "antd";
import type { Assignment } from "../types/canvas";
import { useAppStore } from "../stores/useAppStore";
export const date = (t?: string) =>
  t
    ? new Date(t).toLocaleString("zh-CN", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "未设截止时间";
export function courseColor(course: string) {
  let h = 0;
  for (const c of course) h = (h * 31 + c.charCodeAt(0)) % 360;
  return "hsl(" + h + " 56% 48%)";
}
export function Due({ x }: { x: Assignment }) {
  if (x.submitted) return <Tag color="success">已提交</Tag>;
  if (!x.due) return <Tag>待提交</Tag>;
  const minutes = Math.ceil((Date.parse(x.due) - Date.now()) / 60000),
    h = Math.floor(minutes / 60);
  return (
    <Tag color={h < 24 ? "error" : h < 72 ? "warning" : "processing"}>
      {minutes <= 0
        ? "已逾期"
        : h >= 72
          ? "剩 " + Math.floor(h / 24) + " 天"
          : "剩 " + (h ? h + " 小时 " : "") + (minutes % 60) + " 分钟"}
    </Tag>
  );
}
export function useData() {
  return useAppStore((s) => s.snapshot)!;
}
export function useProfile() {
  return "canvas.chat.v1." + useData().profile + ".";
}
export function pref<T>(key: string, defaultValue: T): T {
  return JSON.parse(localStorage.getItem(key) || "null") ?? defaultValue;
}
