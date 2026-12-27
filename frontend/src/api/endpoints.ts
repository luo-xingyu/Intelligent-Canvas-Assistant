import { request } from "./client";
import type { Snapshot, Transfer, Item } from "../types/canvas";

type Id = { id: string };
type Token = { token: string };
type Fields = Record<string, unknown>;
type Search = { q: string; ids: string[]; staged?: boolean };
type Pending = Token & {
  preview: { op: string; objects: string[]; params: Fields };
};
type Job = Id & { status: string; token?: string };
type Board = { skills: Record<string, Fields>; jobs: Job[] };
type Hits = [string, string, string, number, string][];
type Parts = [string, string][];
export type RuntimeJob = {
  state?: string; text?: string; enabled?: boolean; managed?: boolean;
  percent?: number; system?: boolean;
};
export type Health = {canvas?: string; pan?: string; video?: string; busy?: boolean; error?: string};
export type ScheduleEntry = { name: string; course: string; due: string };
export type FileVersion = {rev:string;name:string;size?:number|null;modified?:string|null};
export type ArchiveJob = {key:string;name:string;folder:string;status:string;error?:string};
type Outputs = {
  fileHistory: {versions:FileVersion[]}|{diff:string};
  timetable: ScheduleEntry[];
  accountHealth: Health;
  archive: {jobs: ArchiveJob[]; done: Record<string, Fields>; count: number};
  noteHits: [string,number,string][];
  pageText: { count: number; page: number; text: string };
  studyAid: Fields;
  migrateNotes: Fields;
  cloudFile: Response;
  filePreview: Parts;
  parts: Parts;
  read: { parts?: Parts; files?: string[] };
  storage: { local: string; cloud: string };
  calendar: { due: string; name: string; course: string }[];
  gradeGroups: {
    weighted: boolean;
    groups: { name: string; weight: number | null; rules: Fields }[];
  };
  videoTools: { tool: string; label: string }[];
  school: Fields;
  runtime: {jobs: Record<string, RuntimeJob>};
  agentConfig: { mcpServers: Fields };
  codex: Fields;
  dashboard: Board;
  generate: Fields;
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
  connections: Fields;
  settings: Fields;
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
  chat: { op: string; ids: string[]; message?: string; scope?: string[] };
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
    refs: { name: string; location: string; text: string }[];
  };
};
type Inputs = {
  fileHistory: Id & {rev?:string};
  timetable: FormData;
  accountHealth: Fields;
  archive: Fields;
  noteHits: {q:string};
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
  codex: Fields;
  agentConfig: Fields;
  dashboard: Fields;
  generate: { q: string };
  skill: Fields;
  run: { name: string; test?: boolean };
  job: Id & { op: "cancel" | "retry" };
  connections: Fields;
  settings: Fields;
  snooze: Fields;
  exit: Fields;
  release: { install?: string };
  windowClosed: Fields;
  tutor: {
    q: string;
    ids: string[];
    selection: string;
  };

  sync: { verify?: boolean; update?: boolean; profile?:string };
  queue: {
    profile?: string;
    op?: "pause" | "resume" | "cancel" | "retry" | "open" | "clear";
    key?: string;
    ids?: string[];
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
