import { useEffect } from "react";
let order: string[] = [],
  index = -1;
export function preview(ids: string[], id: string, page = 1) {
  order = ids;
  index = ids.indexOf(id);
  return openReader(id, page);
}
export default function QuickLookModal() {
  useEffect(() => {
    const box = document.querySelector<HTMLDialogElement>("#box")!;
    const reset = () => {
      order = [];
      index = -1;
    };
    const move = (e: KeyboardEvent) => {
      if (
        !box.open ||
        !box.querySelector("#fileBody") ||
        !["ArrowUp", "ArrowDown"].includes(e.key) ||
        (e.target as HTMLElement).closest("input,textarea,select,video")
      )
        return;
      const next = index + (e.key === "ArrowDown" ? 1 : -1);
      if (!order[next]) return;
      e.preventDefault();
      preview(order, order[next]);
    };
    box.addEventListener("close", reset);
    window.addEventListener("keydown", move);
    return () => {
      box.removeEventListener("close", reset);
      window.removeEventListener("keydown", move);
    };
  }, []);
  return null;
}
