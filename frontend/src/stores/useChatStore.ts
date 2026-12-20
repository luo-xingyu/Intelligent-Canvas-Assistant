import { create } from "zustand";
import { stream } from "../api/streams";
type Chat = {
  sessions: { title: string; raw: string }[];
  active: string;
  busy: boolean;
  count: number;
  streaming: boolean;
  modelSwitching: boolean;
};
export const useChatStore = create<Chat>(() => ({
  sessions: [],
  active: "",
  busy: false,
  count: 0,
  streaming: false,
  modelSwitching: false,
}));
export const runStream: typeof stream = async (...args) => {
  useChatStore.setState({ streaming: true });
  try {
    await stream(...args);
  } finally {
    useChatStore.setState({ streaming: false });
  }
};
