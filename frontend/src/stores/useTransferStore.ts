import { create } from "zustand";
import type { Transfer } from "../types/canvas";
import { api } from "../api/endpoints";
export const useTransferStore = create<{ rows: Transfer[]; open: boolean }>(
  () => ({ rows: [], open: false }),
);
let timer: number,
  seq = 0;
export async function refresh(
  op?: "pause" | "resume" | "cancel" | "retry" | "open",
  key?: string,
) {
  clearTimeout(timer);
  const request = ++seq;
  const rows = await api("queue", { op, key });
  if (request !== seq) return;
  useTransferStore.setState({ rows });
  if (rows.some((r) => ["等待", "传输中"].includes(r.status)))
    timer = window.setTimeout(refresh, 1200);
}
