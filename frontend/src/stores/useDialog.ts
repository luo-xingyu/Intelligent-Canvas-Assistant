import { create } from "zustand";
import { closePreview } from "./usePreview";

import type { Item, Todo, Material } from "../types/canvas";
import type { Skill } from "../api/endpoints";
type Payloads = {
  "": null;
  message: string;
  settings: string;
  upload: string;
  school: React.ComponentProps<typeof import("../features/School").School>;
  jobs: undefined;
  generate: undefined;
  skill: { value?: Partial<Skill>; existing?: boolean };
  tasks: undefined;
  grades: number;
  rules: string;
  todo: { x: Item; old?: Todo };
  delete: string;
  labels: string[];
  review: undefined;
  privacy: undefined;
  event: { course: string; day: string };
  sessions: undefined;
  excerpt: { id: string; loc: string; rows: [string, string][] };
  verification: Material[];
  receipt: {
    title: string;
    op: string;
    r: Record<string, unknown> & {
      失败?: unknown[];
      failedIds?: string[];
      zip?: string;
    };
  };
  lectureJump: { lesson: { name: string; id: string }; startAt: number };
};
export type DialogState = {
  [K in keyof Payloads]: { kind: K; args: Payloads[K] };
}[keyof Payloads];
export const useDialog = create<DialogState>(() => ({
  kind: "",
  args: null,
}));
export function modal<K extends keyof Payloads>(
  kind: K,
  ...args: Payloads[K] extends undefined ? [] : [Payloads[K]]
) {
  useDialog.setState({ kind, args: args[0] } as DialogState, true);
}
export function closeBox() {
  modal("", null);
  closePreview();
}
