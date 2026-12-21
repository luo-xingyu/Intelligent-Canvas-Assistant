import { create } from "zustand";
import type { Snapshot } from "../types/canvas";
export type Review = {
  title: string;
  objects: string[];
  details: string;
  previous?: { time: string; place: string; action: string };
  writes: boolean;
  submit: boolean;
  live: boolean;
  blocked: boolean;
  execute: (b: { disabled: boolean }) => Promise<void>;
  cancel: () => Promise<void>;
};
export type Release = {
  notes?: string;
  message: string;
  file?: string;
  version: string;
};
type State = {
  selection?: string;
  checkTarget?: string;
  fileQuery?: { course: string; q: string };
  date?: string;
  drawer?: "notifications" | "transfers" | "mentor" | { article: string };
  syncing?: boolean;

  snapshot?: Snapshot;
  names: string[];
  tab: number;
  course: string;
  ready: boolean;
  failed: boolean;
  palette: boolean;
  welcome: boolean;
  review?: Review;
  release?: Release;
};
export const useAppStore = create<State>(() => ({
  names: [],
  tab: 6,
  course: "",
  ready: false,
  failed: false,
  palette: false,
  welcome: false,
}));
export const set = useAppStore.setState;
