import type { Item } from "../types/canvas";

export function resourceLabel(item: Item) {
  const path = (item.kind === "f" && item.folder) || item.module;
  const week = item.kind === "f" && item.week ? `第 ${item.week} 周` : "";
  return [
    item.course,
    path,
    week && !path?.replace(/\s/g, "").includes(week.replace(/\s/g, "")) && week,
  ]
    .filter(Boolean)
    .join(" · ");
}
