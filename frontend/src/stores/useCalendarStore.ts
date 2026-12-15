import { create } from "zustand";
export type Plan = {
  local: number;
  course: string;
  name: string;
  due: string;
  refs: string[];
};
export const useCalendarStore = create<{ events: Plan[] }>(() => ({
  events: [],
}));
