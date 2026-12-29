import { useAppStore } from "./useAppStore";
import { create } from "zustand";
import type { Transfer } from "../types/canvas";
import { api } from "../api/endpoints";
export const useTransferStore = create<{ rows: Transfer[]; error?: string }>(
  () => ({ rows: [] }),
);
let timer: number,
  seq = 0;
export async function refresh(
  op?:
    | "pause"
    | "resume"
    | "cancel"
    | "retry"
    | "open"
    | "clear"
    | "pauseAll"
    | "resumeAll"
    | "retryAll"
    | "first",
  key?: string,
) {
  clearTimeout(timer);
  const request = ++seq;
  if (!useAppStore.getState().ready) return;
  try {
    const profile = useAppStore.getState().snapshot?.profile;
    const rows = await api("queue", { op, key, profile });
    if (request !== seq || profile !== useAppStore.getState().snapshot?.profile)
      return;
    const saved = rows
      .filter((r) => !r.cloud && ["已下载", "已跳过"].includes(r.status))
      .map((r) => r.id);
    if (profile && saved.length) {
      const key = "canvas.chat.v1." + profile + ".downloads";
      localStorage.setItem(
        key,
        JSON.stringify([
          ...new Set([
            ...saved,
            ...JSON.parse(localStorage.getItem(key) || "[]"),
          ]),
        ]),
      );
    }
    useTransferStore.setState({ rows, error: undefined });
    if (rows.some((r) => ["等待", "传输中"].includes(r.status)))
      timer = window.setTimeout(refresh, 1200);
  } catch (error) {
    if (request === seq)
      useTransferStore.setState({
        error: error instanceof Error ? error.message : "暂时无法读取传输队列",
      });
  }
}
