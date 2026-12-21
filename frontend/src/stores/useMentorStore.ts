import { useAppStore } from "./useAppStore";
import { create } from "zustand";
type Mentor = {
  ids: string[];
  draft: string;
  selection: string;
  provider: string;
};
export const useMentorStore = create<Mentor>(() => ({
  ids: [],
  draft: "",
  selection: "",
  provider: "default",
}));
export function mentor(
  ids: string[],
  draft: string,
  selection: string,
  provider: string,
) {
  useMentorStore.setState({
    ids,
    draft: draft || useMentorStore.getState().draft,
    selection,
    provider,
  });
  useAppStore.setState({ drawer: "mentor" });
}
