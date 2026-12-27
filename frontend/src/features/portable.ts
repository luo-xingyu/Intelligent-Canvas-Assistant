const str = (x: unknown) => typeof x === "string";
const num = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);
const list = (v: unknown, f: (value: unknown) => boolean) =>
  Array.isArray(v) && v.every(f);
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const timed = (x: unknown): x is [number, string, ...unknown[]] =>
  Array.isArray(x) && num(x[0]) && x[0] >= 0 && str(x[1]);
const grade = (x: unknown): x is Record<string, unknown> =>
  record(x) && str(x.name);
export function portable(k: string, v: unknown) {
  if (k === "preferences")
    return (
      record(v) &&
      num(v.minutes) &&
      [0, 5, 15, 30, 60].includes(v.minutes) &&
      typeof v.notify === "boolean"
    );
  if (/^(openTabs|recent|review\.progress\..+)$/.test(k)) return list(v, str);
  if (k === "courseStyles")
    return (
      record(v) &&
      Object.values(v).every(
        (x) =>
          record(x) &&
          (!x.alias || str(x.alias)) &&
          (!x.color || (str(x.color) && /^#[\da-f]{6}$/i.test(x.color))) &&
          (!x.group || str(x.group)),
      )
    );
  if (/^lecture\.\d+\.pages$/.test(k))
    return list(
      v,
      (x) =>
        record(x) &&
        str(x.id) &&
        str(x.rev) &&
        num(x.time) &&
        Number.isInteger(x.page),
    );
  if (k === "lecture.history")
    return list(
      v,
      (x) =>
        record(x) &&
        str(x.id) &&
        str(x.name) &&
        /^\d+$/.test(x.id) &&
        num(x.time) &&
        num(x.duration),
    );
  if (/^lecture\.\d+\.chapters$/.test(k))
    return list(v, (x) => timed(x) && str(x[2]));
  if (/^(lecture\.\d+|[\w-]+)\.(notes|subs)$/.test(k)) return list(v, timed);
  if (/^[\w-]+\.bookmarks$/.test(k)) return list(v, Number.isInteger);
  if (/^[\w-]+\.readingPage$/.test(k))
    return num(v) && Number.isInteger(v) && v > 0;
  if (/^[\w-]+\.noteDraft$/.test(k)) return str(v);
  if (/^[\w-]+\.highlights$/.test(k))
    return list(
      v,
      (x) =>
        record(x) &&
        num(x.id) &&
        Number.isInteger(x.page) &&
        str(x.text) &&
        str(x.note) &&
        list(
          x.rects,
          (r) => Array.isArray(r) && r.length === 4 && list(r, num),
        ),
    );
  if (/^cards\..+/.test(k))
    return list(
      v,
      (x) =>
        record(x) &&
        str(x.id) &&
        str(x.q) &&
        str(x.a) &&
        (!x.due || num(x.due)) &&
        (!x.source ||
          (record(x.source) &&
            str(x.source.name) &&
            str(x.source.text) &&
            (str(x.source.file) ||
              (str(x.source.lesson) && /^\d+$/.test(x.source.lesson))))),
    );
  if (k === "gpa.goal") return num(v);
  if (k === "gpa.plan")
    return list(
      v,
      (x) =>
        grade(x) &&
        (x.credit == null || num(x.credit)) &&
        (x.gpa == null || num(x.gpa)),
    );
  if (/^projection\..+/.test(k))
    return list(
      v,
      (x) =>
        grade(x) &&
        (x.weight == null || num(x.weight)) &&
        (x.score == null || num(x.score)),
    );
  return (
    /^pan\.[\w-]+\.bindings$/.test(k) &&
    record(v) &&
    Object.values(v).every(str)
  );
}
export function combine(k: string, a: unknown, b: unknown) {
  if (k === "courseStyles" || k.endsWith(".bindings"))
    return record(a) && record(b) ? { ...b, ...a } : a;
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    k === "gpa.plan" ||
    k.startsWith("projection.")
  )
    return a;
  const key = (x: unknown) => JSON.stringify(record(x) ? (x.id ?? x) : x);
  const seen = new Set(a.map(key));
  return [...a, ...b.filter((x) => !seen.has(key(x)))];
}

// Chat text is private. Only an explicitly requested local export can include it.
type Backup = {
  title: string;
  current: string | null;
  sessions: { raw: string; title: string; at: number }[];
};
export function validateConversations(bundle: unknown): bundle is Backup {
  function validRaw(raw: unknown) {
    if (!str(raw)) return false;
    try {
      const chat = JSON.parse(raw);
      return (
        record(chat) &&
        list(
          chat.rows,
          (r) => record(r) && str(r.text) && typeof r.mine === "boolean",
        ) &&
        list(chat.context ?? [], str) &&
        str(chat.next ?? "") &&
        str(chat.inlineId ?? "")
      );
    } catch {
      return false;
    }
  }
  return (
    record(bundle) &&
    str(bundle.title) &&
    (bundle.current === null || validRaw(bundle.current)) &&
    list(
      bundle.sessions,
      (row) =>
        record(row) && str(row.title) && num(row.at) && validRaw(row.raw),
    )
  );
}

export function conversationChanges(
  prefix: string,
  backup: unknown,
  policy: string,
  storage: Pick<Storage, "getItem">,
) {
  if (!validateConversations(backup)) throw Error("对话备份不完整，未导入");
  const currentKey = prefix.slice(0, -1);
  const current = storage.getItem(currentKey);
  const sessions = storage.getItem(prefix + "sessions");
  const title = storage.getItem(prefix + "activeTitle");
  const changes: [string, string | null, string][] = [];
  const incoming = [...backup.sessions];
  if (
    current &&
    policy === "合并" &&
    backup.current &&
    backup.current !== current
  )
    incoming.unshift({
      title: backup.title || "导入的对话",
      at: Date.now(),
      raw: backup.current,
    });
  if (backup.current && (!current || policy === "使用备份")) {
    changes.push(
      [currentKey, current, backup.current],
      [prefix + "activeTitle", title, JSON.stringify(backup.title)],
    );
  }
  if (sessions === null || policy !== "保留本机") {
    let rows = incoming;
    if (sessions && policy === "合并") {
      rows = JSON.parse(sessions);
      const seen = new Set(rows.map((r) => r.raw));
      for (const row of incoming) {
        if (!seen.has(row.raw) && row.raw !== current) rows.push(row);
        seen.add(row.raw);
      }
    }
    changes.push([prefix + "sessions", sessions, JSON.stringify(rows)]);
  }
  return changes;
}
