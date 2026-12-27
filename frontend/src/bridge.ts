import { preview } from "./components/common/QuickLookModal";

import { initialize } from "./features/workspace";
import { api } from "./api/endpoints";
import { native } from "./api/desktopBridge";
import {
  set,
  useAppStore,
  type Review,
  type Release,
} from "./stores/useAppStore";
import { useCalendarStore, type Plan } from "./stores/useCalendarStore";
import { runStream, useChatStore } from "./stores/useChatStore";
import { mentor } from "./stores/useMentorStore";
import { refresh } from "./stores/useTransferStore";
import type { Snapshot } from "./types/canvas";
export const paths = [
  "assignments",
  "updates",
  "files",
  "assistant",
  "campus",
  "campus/cloud",
  "overview",
  "courses",
  "calendar",
  "grades",
  "transfers",
  "settings",
];
export const titles = [
  "作业中心",
  "通知与待办",
  "课程资料",
  "对话助手",
  "校园服务",
  "校园服务",
  "学习概览",
  "我的课程",
  "学习日历",
  "成绩与反馈",
  "传输队列",
  "设置",
];
export function route(path: string) {
  const clean = path.split("?")[0].replace(/^\//, "");
  if (clean.startsWith("courses/")) return 7;
  const n = paths.indexOf(clean);
  return n < 0 ? 6 : n;
}
export function start(navigate: (path: string) => void) {
  initialize(createHost(navigate));
}
export function createHost(navigate: (path: string) => void) {
  const saved = (k: string, v: unknown) => {
    if (k === "events") useCalendarStore.setState({ events: v as Plan[] });
    if (k === "sessions" && Array.isArray(v))
      useChatStore.setState({ sessions: v });
  };

  const workspace = {
    modelSwitching: () => useChatStore.getState().modelSwitching,
    preview,
    article: (article: string) => set({ drawer: { article } }),
    date: (date: string) => set({ date }),
    syncing: (syncing: boolean) => set({ syncing }),
    chat: (busy: boolean, count: number) =>
      useChatStore.setState({ busy, count }),
    transfers: () => {
      set({ drawer: "transfers" });
      void refresh();
    },
    api,
    native,
    mentor,
    saved,
    stream: runStream,

    initial: route(location.hash.slice(1)),
    search: () => set({ palette: true }),
    confirm: (review: Review) => set({ review }),
    update: (release: Release) => set({ release }),
    failed: () => set({ failed: true }),
    page(
      tab: number,
      snapshot: Snapshot,
      names: string[],
      course: string,
      selection?: string,
    ) {
      const state = useAppStore.getState();
      set({ tab, snapshot: { ...snapshot }, names, course, selection });
      if (tab === 10) {
        set({ drawer: "transfers" });
        void refresh();
      }
      if (!state.ready) return;
      const next =
        "/" +
        paths[tab] +
        (tab === 7 && course ? "/" + encodeURIComponent(course) : "");
      if (
        location.hash.split("?")[0] !== "#" + next &&
        (tab !== state.tab || course !== state.course)
      )
        navigate(next);
    },
    ready(data: Snapshot) {
      const key = "canvas.chat.v1." + data.profile;
      useChatStore.setState({ active: key });
      for (const name of ["events", "sessions"]) {
        const raw = localStorage.getItem(key + "." + name);
        if (raw) saved(name, JSON.parse(raw));
      }
      set({
        ready: true,
        welcome:
          !location.hash && !data.live && !localStorage.onboardingComplete,
      });
      void refresh();
    },
  };

  return workspace;
}
