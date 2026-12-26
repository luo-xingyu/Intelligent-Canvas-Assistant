import { create } from "zustand";
import { closePreview } from "./usePreview";

export const useDialog = create<{ kind: string; args: unknown }>(() => ({
  kind: "",
  args: null,
}));
export function modal(kind: string, args?: unknown) {
  useDialog.setState({ kind, args });
}
export function closeBox() {
  modal("");
  closePreview();
}
