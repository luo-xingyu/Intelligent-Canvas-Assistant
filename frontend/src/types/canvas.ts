export type Course = { id: string; name: string };
type Resource = {
  id: string;
  name: string;
  course: string;
  body?: string;
  posted?: string;
  module?: string;
};
export type Assignment = Resource & {
  kind: "a";
  submitted: boolean;
  due?: string;
};
export type Material = Resource & { kind: "f"; size?: number };
export type Announcement = Resource & { kind: "n" };
export type Grade = Resource & { kind: "g"; score?: number };
export type Item = Assignment | Material | Announcement | Grade;
export type Todo = { id: string; name: string; at?: string; time?: string };
export type Snapshot = {
  items: Record<string, Item>;
  courses: Record<string, string>;
  live: boolean;
  model: string;
  version: string;
  profile: string;
  synced: string;
  desktop?: { enabled: boolean };
  todos: Record<string, Todo>;
};
export type Transfer = {
  name: string;
  key: string;
  status: string;
  bytes: number;
  total: number;
  error?: string;
};
