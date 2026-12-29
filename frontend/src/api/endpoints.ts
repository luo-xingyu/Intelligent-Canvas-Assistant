import { request } from "./client";
import type { Snapshot, Transfer, Item } from "../types/canvas";

type Id = { id: string };
type Token = { token: string };
type Fields = Record<string, unknown>;
type Search = { q: string; ids: string[]; staged?: boolean };
type Pending = Token & {
  preview: {
    op: string;
    previous?: { time: string; place: string; action: string };
    objects: string[];
    params: Fields;
  };
};
export type Skill = {
  name: string;
  plan: string;
  enabled: boolean;
  history?: { plan: string; at: string }[];
  builtin?: boolean;
  minutes: number;
  next?: string;
};
export type SchoolRow = {
  name: string;
  id: string;
  folder: boolean;
  size?: number | null;
  time?: string;
  title?: string;
};
type Job = Id & {
  status: string;
  token?: string;
  name: string;
  lines: string[];
  log: { step: string; text: string; at: string }[];
  at: string;
  error?: string;
};
type ModelFields = {
  MODEL: string;
  AI_PROVIDER: string;
  OLLAMA_URL: string;
  API_BASE_URL: string;
  CODEX_EFFORT?: string;
};
type ConnectionSettings = ModelFields & {
  activeModelProfile: string;
  activeCanvasAccount: string;
  canvasAccounts: { id: string; name: string }[];
  taskRoutes: Record<string, string>;
  modelProfiles: (ModelFields &
    Id & { name: string; protected?: boolean; hasKey?: boolean })[];
  MODE: string;
  CANVAS_URL: string;
  hasToken: boolean;
  vaultAvailable: boolean;
  protectedCanvas: boolean;
  message: string;
  model: string;
};
type Board = {
  desktop: {
    enabled: boolean;
    minutes: number;
    login: boolean;
    quiet?: number[];
  };
  nextReminder?: string;
  nextSync?: string;
  snooze: string;
  error?: string;
  notices?: { at: string; status: string; message: string }[];
  skills: Record<string, Skill>;
  jobs: Job[];
};
type Hits = [string, string, string, number, string][];
type Parts = [string, string][];
export type RuntimeJob = {
  state?: string;
  text?: string;
  enabled?: boolean;
  managed?: boolean;
  percent?: number;
  system?: boolean;
};
export type Health = {
  canvas?: string;
  pan?: string;
  video?: string;
  busy?: boolean;
  error?: string;
};
export type ScheduleEntry = { name: string; course: string; due: string };
export type FileVersion = {
  rev: string;
  name: string;
  size?: number | null;
  modified?: string | null;
};
export type ArchiveJob = {
  key: string;
  name: string;
  folder: string;
  status: string;
  error?: string;
};
export type Outputs = {
  noted: { ids: string[] };
  offlineCourses: Record<
    string,
    { limit: number; missing: number; bytes: number; skipped: number }
  >;
  pdfNav: {
    count: number;
    outline: { title: string; page: number; depth: number }[];
    matches: { title: string; page: number }[];
  };
  background: {
    paused: boolean;
    indexed: number;
    pages: number;
    name?: string;
    pending: { id: string; name: string }[];
    failed: { id: string; name: string; error: string }[];
  };
  testNotice: Fields;
  cache: {
    offline: boolean;
    groups: Record<string, { count: number; size: number }>;
    free: number;
  };
  progressCloud: { bundle: unknown };
  fileHistory: { versions: FileVersion[] } | { diff: string };
  validateSkill: { plan: string };
  prefetch: { size: number };
  offlineExport: { count: number; path: string };
  timetable: ScheduleEntry[];
  accountHealth: Health;
  archive: { jobs: ArchiveJob[]; done: Record<string, Fields>; count: number };
  noteHits: [string, number, string][];
  notebook: { text: string };
  align: { rows: { id: string; page: number; rev: string; time: number }[] };
  receipt: { at?: string; late?: boolean };
  pageText: {
    lines?: [string, number, number, number, number][];
    count: number;
    page: number;
    text: string;
  };
  studyAid: Fields;
  migrateNotes: Fields;
  cloudFile: Response;
  filePreview: Parts;
  parts: Parts;
  read: { parts?: Parts; files?: string[] };
  storage: {
    default: string;
    mirror: boolean;
    cloudMirror: boolean;
    vault: string;
    local: string;
    cloud: string;
  };
  calendar: { due: string; name: string; course: string }[];
  gradeGroups: {
    weighted: boolean;
    groups: { name: string; weight: number | null; rules: Fields }[];
  };
  videoTools: { tool: string; label: string }[];
  school: Fields & {
    used: number | null;
    total: number | null;
    space?: string;
    status: string;
    repair?: boolean;
    urls: string[];
    url: string;
    path: string;
    folder: string;
    rows: SchoolRow[];
  };
  runtime: { jobs: Record<string, RuntimeJob> };
  agentConfig: { mcpServers: { zhike: { command: string; args: string[] } } };
  codex: Fields & {
    registration?: string;
    tools?: string[];
    installed?: boolean;
    loggedIn?: boolean;
    system?: string;
    version?: string;
    warning?: string;
    models?: { id: string; name?: string; efforts?: string[] }[];
  };
  dashboard: Board;
  generate: Skill;
  skill: Board;
  run: Job;
  job: Job;
  release: {
    message: string;
    file?: string;
    version: string;
    newer: boolean;
    currentVersion: string;
  };
  taskRoutes: { ok: boolean };
  connections: ConnectionSettings;
  settings: NonNullable<Snapshot["desktop"]>;
  exit: { ok: boolean };
  snooze: { ok: boolean };
  windowClosed: { background: boolean };
  index: Snapshot;
  cancel: Snapshot;
  check: {
    draft: Id & { name: string; version: string };
    results: [string, string, string][];
    advice?: string[];
    parts: Parts;
    error?: string;
  };
  localHits: [string, string, string][];
  search: Hits;
  rank: Hits;
  chat: {
    op: string;
    ids: string[];
    message?: string;
    scope?: string[];
    next?: string;
    draft?: Partial<Skill>;
    name?: string;
    steps?: string[];
    query?: string;
    remaining?: string[];
  };
  prepare: Pending;
  preview: Pending;
  retry: Pending;
  confirm: Fields;
  manifest: string[];

  state: Snapshot;
  sync: Snapshot;
  queue: Transfer[];
  analyze: Item;
  mathText: { html: string };
  tutor: {
    answer: string;
    refs: { id: string; name: string; location: string; text: string }[];
  };
};
export type Inputs = {
  noted: Fields;
  offlineCourses: {
    profile: string;
    op?: "set";
    limit?: number;
    courses?: string[];
    confirm?: boolean;
  };
  pdfNav: Id & { q?: string };
  background: {
    profile: string;
    op?: "pause" | "resume" | "first" | "retry";
    id?: string;
  };
  testNotice: Fields;
  cache: Fields;
  progressCloud: Fields;
  fileHistory: Id & { rev?: string };
  validateSkill: { plan: string };
  prefetch: Fields;
  offlineExport: Fields;
  timetable: FormData;
  accountHealth: Fields;
  archive: Fields;
  noteHits: { q: string };
  notebook: Id & Fields;
  align: { ids: string[]; cues: [number, string][] };
  receipt: Id;
  pageText: { id: string; page: number };
  studyAid: Fields;
  migrateNotes: Fields;
  state: Fields;
  index: { ids: string[] };
  localHits: { q: string };
  search: Search;
  rank: Search;
  parts: Id;
  chat: { q: string; context: string[]; staged?: boolean };
  prepare: { op: string; ids: string[]; params: Fields };
  confirm: Pending;
  cancel: Token;
  retry: Token;
  manifest: Token;
  read: Id & { member?: string };
  filePreview: Id;
  storage: Fields;
  calendar: Fields;
  gradeGroups: { cid: string };
  videoTools: { cid: string };
  cloudFile: { key: string };
  codex: Fields & {
    registration?: string;
    tools?: string[];
    installed?: boolean;
    loggedIn?: boolean;
    system?: string;
    version?: string;
    warning?: string;
    models?: { id: string; name?: string; efforts?: string[] }[];
  };
  agentConfig: Fields;
  dashboard: Fields;
  generate: { q: string };
  skill: Fields;
  run: { name: string; test?: boolean };
  job: Id & { op: "cancel" | "retry" };
  taskRoutes: Fields;
  connections: Fields;
  settings: Fields;
  snooze: Fields;
  exit: Fields;
  release: { install?: string };
  windowClosed: Fields;
  tutor: {
    q: string;
    ids: string[];
    selection?: string;
    extend?: boolean;
    followUp?: string;
  };

  sync: { verify?: boolean; update?: boolean; profile?: string };
  queue: {
    profile?: string;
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
      | "first";
    key?: string;
    ids?: string[];
    semester?: boolean;
    cloud?: boolean;
  };
  check: FormData;
  preview: { token: string };
  analyze: { id: string };
  mathText: { text: string };
  school: { site: "video" | "pan"; [key: string]: unknown };
  runtime: Fields;
};
export async function api<A extends keyof Outputs>(
  action: A,
  body?: Inputs[A],
  signal?: AbortSignal,
): Promise<Outputs[A]> {
  const res = await request(action, body, signal);
  if (action === "cloudFile") return res as Outputs[A];
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("助手服务返回格式异常");
  return res.json();
}
