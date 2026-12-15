import { create } from "zustand";
import { stream } from "../api/streams";
type Chat = {
  engine: "default" | "codex";
  sessions: { title: string; raw: string }[];
  active: string;
  busy: boolean;
  count: number;
  streaming: boolean;
};
export const useChatStore = create<Chat>(() => ({
  engine: "default",
  sessions: [],
  active: "",
  busy: false,
  count: 0,
  streaming: false,
}));
export const runStream: typeof stream = async (...args) => {
  useChatStore.setState({ streaming: true });
  try {
    await stream(...args);
  } finally {
    useChatStore.setState({ streaming: false });
  }
};
