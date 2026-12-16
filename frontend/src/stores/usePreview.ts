import { create } from "zustand";
type Look = { ids: string[]; id: string; page: number };
export const useLook = create<Look>(() => ({ ids: [], id: "", page: 1 }));
export function closePreview() {
  useLook.setState({ id: "", ids: [] });
}
