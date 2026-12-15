import { markdown, controls } from "./components/common/classic";
import DOMPurify from "dompurify";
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
  const clean = path.replace(/^\//, "");
  if (clean.startsWith("courses/")) return 7;
  const n = paths.indexOf(clean);
  return n < 0 ? 6 : n;
}
declare global {
  var study: {
    route: (i: number, name?: string) => void;
    review: (token: string) => Promise<void>;
    calendar: (rows: Plan[]) => void;
    history: (row: object) => void;
  };
  function sync(): Promise<void>;
  function connections(section?: string): void;
  function dock(ids?: string[], question?: string): void;
  function enterCourse(i: number): void;
  function jump(id: string): void;
  function previewFile(id: string): void;
  function sessions(): void;
  function taskCenter(): void;
  function storagePanel(): void;
  function agentSetup(): void;
  function syncSettings(): void;
  function privacy(): void;
  function checkRelease(manual: boolean): void;
  function tell(message: string): void;
  function ask(q: string): void;
  function review(course: string): void;
}
export function start(navigate: (path: string) => void) {
  const saved = (k: string, v: unknown) => {
    if (k === "events") useCalendarStore.setState({ events: v as Plan[] });
    if (k === "engine" || k === "sessions") useChatStore.setState({ [k]: v });
  };
  Object.assign(window, {
    workspace: {
      markdown,
      controls,
      api,
      native,
      mentor,
      saved,
      stream: runStream,
      clean: (html: string) => DOMPurify.sanitize(html),
      initial: route(location.hash.slice(1)),
      search: () => set({ palette: true }),
      confirm: (review: Review) => set({ review }),
      update: (release: Release) => set({ release }),
      failed: () => set({ failed: true }),
      page(tab: number, snapshot: Snapshot, names: string[], course: string) {
        const state = useAppStore.getState();
        set({ tab, snapshot: { ...snapshot }, names, course });
        if (tab === 10) void refresh();
        if (!state.ready) return;
        const next =
          "/" +
          paths[tab] +
          (tab === 7 && course ? "/" + encodeURIComponent(course) : "");
        if (
          location.hash !== "#" + next &&
          (tab !== state.tab || course !== state.course)
        )
          navigate(next);
      },
      ready(data: Snapshot) {
        const key = "canvas.chat.v1." + data.profile;
        useChatStore.setState({ active: key });
        for (const name of ["events", "engine", "sessions"]) {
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
    },
  });
  const list = [
    "companion",
    "tasks",
    "campus",
    "settings",
    "icons",
    "math/katex.min",
    "math/auto-render.min",
    "study",
    "files",
    "mentor",
    "school",
    "codex",
    "extra",
    "app",
  ];
  for (const file of list) {
    const script = document.createElement("script");
    script.src = "/static/" + file + ".js";
    script.async = false;
    script.onerror = () => {
      set({ failed: true });
      document.getElementById("view")!.textContent =
        "组件加载失败：" + file + "。请重新启动知课。";
    };
    document.body.append(script);
  }
}
