import { confirmAction } from "./confirmAction";
import renderMathInElement from "katex/contrib/auto-render";
import { create } from "zustand";
import { api } from "../api/endpoints";
import { closePreview } from "../stores/usePreview";
export function openCloud(id) {
  modal("upload", id);
}
let workspace;

export const useDialog = create(() => ({ kind: "", args: null }));
export function modal(kind, args) {
  useDialog.setState({ kind, args });
}
export function closeBox() {
  modal("");
  closePreview();
}
export const useMessages = create(() => ({
  revision: 0,
  rows: [],
  draft: "",
  active: null,
  allowCourses: false,
}));
export function editMessage(draft) {
  chatDraft = draft;
  useMessages.setState({ draft });
}
function redrawChat() {
  workspace.chat(!!activeChat, context.length);
  useMessages.setState({
    rows: [...historyRows],
    draft: chatDraft,
    active: activeChat && { ...activeChat },
    inlineId,
    checked,
    retryChat,
    expansion,
    context,
  });
}
function progress(phase) {
  activeChat.phase = phase;
  redrawChat();
}
function editSkill(value) {
  modal("skill", { value });
}
function taskCenter() {
  modal("tasks");
}
function sessions() {
  modal("sessions");
}
function rules() {
  modal("rules", selected);
}
function connections(section = "canvas") {
  modal("settings", typeof section === "string" ? section : "canvas");
}
function storagePanel() {
  connections("storage");
}
function syncSettings() {
  connections("sync");
}

function privacy() {
  modal("privacy");
}
function gradeCalc(i) {
  modal("grades", i);
}
function addEvent() {
  modal("event", { day: day(dateFocus), course: calCourse });
}
function editLabels() {
  modal("labels", chosen);
}
function deleteTodo(id) {
  return data.todos[id].remote
    ? modal("delete", id)
    : prepare("delete", [id], {});
}
export function setModel(name) {
  data.model = name;
  show(tab);
}
export function reminders() {
  return { threshold, ...preferences };
}
export async function verifyFiles() {
  if (!(await confirmAction("重新下载已缓存的课程文件并逐字节核验？"))) return;
  tell("正在核验已缓存文件…");
  data = await api("sync", { verify: true });
  items = data.items;
  show(2);
  modal(
    "verification",
    all("f").filter((f) => f.verification),
  );
}
export async function excerpt(id, loc, piece) {
  const parts = await api("parts", { id });
  const i = parts.findIndex(([l, t]) => l === loc && (!piece || piece === t));
  if (i < 0) return tell("原文已更新，请重新检索");
  modal("excerpt", { id, loc, rows: parts.slice(Math.max(0, i - 1), i + 3) });
}
const ops = {
  label: "设置本地分类",
  todo: "保存待办",
  delete: "删除待办",
  rules: "保存清单",
  submit: "提交作业",
  download: "批量下载",
  merge: "合并资料",
  summary: "生成摘要",
};
let data = {},
  items = {},
  tab = 6,
  selected,
  draft,
  checked,
  chosen = [],
  context = [],
  historyRows = [],
  next = "",
  timer,
  threshold = Number(localStorage.hours || 48);
export const useNotice = create(() => ({ text: "" }));
function tell(msg) {
  clearTimeout(timer);
  useNotice.setState({ text: msg });
  timer = setTimeout(() => useNotice.setState({ text: "" }), 3800);
}

window.onunhandledrejection = (e) => {
  let msg = e.reason.message || "连接失败";
  tell(msg);
};
const fmt = (t) =>
  t
    ? new Date(t).toLocaleString("zh-CN", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "未设置";
const all = (k) => Object.values(items).filter((x) => x.kind == k);
let syncing = false;
async function sync(update = false, init = false, auto = false) {
  if (syncing) return;
  syncing = true;
  workspace.syncing(true);
  const previous = data;
  if (!auto) tell("正在读取课程…");
  try {
    data = await api(init ? "state" : "sync", { update });
  } finally {
    syncing = false;
    workspace.syncing(false);
  }

  items = data.items;
  if (init) {
    loadConversation();
    if (
      localStorage.updates === "yes" &&
      Date.now() - Number(localStorage.lastUpdate || 0) > 86400000
    )
      checkRelease();
  }
  if (data.profile) notifyUpdates(init ? data : previous);
  chosen = chosen.filter((i) => items[i]);
  context = context.filter((i) => items[i]);

  if (inlineId && !items[inlineId]) inlineId = null;

  useNotice.setState({ text: "" });
  if (
    !auto ||
    (!activeChat &&
      !useDialog.getState().kind &&
      [0, 1, 6, 7, 8, 9].includes(tab) &&
      !document.querySelector("input:focus,textarea:focus"))
  )
    show(tab);
}
function show(i) {
  tab = i;

  workspace.page(i, data, courses(), course, selected);
  redrawChat();
}
function select(id) {
  selected = id;
  show(0);
}
async function analyze(id) {
  items[id] = await api("analyze", { id });
  return items[id];
}
function submitDraft() {
  return prepare("submit", [draft.id], { version: draft.version });
}
async function todo(id) {
  let x = items[id],
    old = data.todos[id];
  if (x.pending && !old) {
    tell("正在提取公告事项…");
    try {
      x = await analyze(id);
    } catch {
      tell("未能识别公告，可直接选择时间");
    }
  }

  modal("todo", { x, old });
}
async function previewFile(id, page = 1) {
  return workspace.preview(
    all("f").map((x) => x.id),
    id,
    page,
  );
}
let pending;
async function prepare(op, ids, params) {
  pending = await api("prepare", { op, ids, params });
  displayPreview();
}
function displayPreview() {
  let p = pending.preview;
  const op = p.op;
  const blocked = op === "submit" && !data.canSubmit;
  closeBox();
  return workspace.confirm({
    title: ops[op],
    objects: p.objects,
    details: explain(p.params),
    writes: !!(p.params.syncCanvas || op === "submit"),
    previous: p.previous,
    blocked,
    submit: op === "submit",
    live: data.live,
    execute,
    cancel,
  });
}
async function cancel() {
  const p = pending;
  pending = null;
  closeBox();
  if (p) await api("cancel", { token: p.token });
}
async function execute(b) {
  b.disabled = true;
  let r;
  try {
    r = await api("confirm", pending);
  } finally {
    b.disabled = false;
  }
  const op = pending.preview.op;
  pending = null;
  if (["submit", "rules"].includes(op)) {
    draft = null;
    checked = null;
  }
  data = await api("state");
  items = data.items;
  historyRows.push({ text: ops[op] + " · " + explain(r) });
  saveConversation();
  show(tab);
  modal("receipt", { r, op, title: ops[op] });
}
function explain(value) {
  const labels = {
    category: "资料类型",
    week: "周次",
    time: "北京时间",
    syncCanvas: "写入 Canvas 个人待办",
    syncedCanvas: "已同步 Canvas",
    place: "地点",
    action: "行动",
    name: "名称",
    size: "大小（字节）",
    version: "文件版本",
    folder: "目标目录",
    topic: "主题",
    rules: "要求",
    submitted_at: "提交时间",
    workflow_state: "平台状态",
    id: "标识",
  };
  return Object.entries(value)
    .filter(
      ([k, v]) =>
        !["at", "remote", "rev", "zip", "source", "url", "failedIds"].includes(
          k,
        ) && v !== "",
    )
    .map(
      ([k, v]) =>
        (labels[k] || k) +
        "：" +
        (typeof v === "boolean"
          ? v
            ? "是"
            : "否"
          : Array.isArray(v)
            ? "\n" +
              v.map((x) => (Array.isArray(x) ? x.join(" · ") : x)).join("\n")
            : v),
    )
    .join("\n");
}
const read = (k, def = []) =>
    JSON.parse(localStorage.getItem(historyKey + "." + k) || "null") ?? def,
  write = (k, v) => {
    localStorage.setItem(historyKey + "." + k, JSON.stringify(v));
    workspace.saved(k, v);
  };
let course = "",
  dateFocus = new Date(),
  events = [],
  calCourse = "";
function courses() {
  return [
    ...new Set([
      ...Object.values(data.courses || {}),
      ...Object.values(items).map((x) => x.course),
    ]),
  ].filter(Boolean);
}
function day(d) {
  let x = new Date(d);
  return [
    x.getFullYear(),
    String(x.getMonth() + 1).padStart(2, "0"),
    String(x.getDate()).padStart(2, "0"),
  ].join("-");
}
function jump(i) {
  closeBox();
  const x = items[i];
  if (x.kind === "a") select(i);
  else if (x.kind === "f")
    workspace.preview(
      all("f").map((x) => x.id),
      i,
    );
  else if (x.kind === "n") workspace.article(i);
  else workspace.article(i);
}
function enterCourse(i) {
  course = courses()[i];

  show(7);
}
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && data.items) {
    e.preventDefault();
    workspace.search();
  }
});
function agenda() {
  return [
    ...all("a"),
    ...Object.values(data.todos).map((t) => ({ ...t, due: t.at || t.time })),
    ...events,
    ...read("events"),
  ]
    .filter((x) => x.due && (!calCourse || x.course === calCourse))
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
}
function openPlan(id) {
  const x = read("events").find((x) => x.local === id);
  dock(x.refs, x.name);
}
function removeEvent(id) {
  write(
    "events",
    read("events").filter((x) => x.local !== id),
  );
  show(8);
}
function exportCal() {
  let stamp = (t) =>
    new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  let text = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ZhiKe//Student//ZH",
    ...agenda().flatMap((x, i) => [
      "BEGIN:VEVENT",
      "UID:" + stamp(x.due) + "-" + i + "@zhike",
      "DTSTAMP:" + stamp(Date.now()),
      "DTSTART:" + stamp(x.due),
      "SUMMARY:" +
        String(x.name)
          .replace(/[\\;,]/g, "\\$&")
          .replace(/[\r\n]+/g, "\\n"),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
  a.download = "知课.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function checkRelease(manual = false) {
  try {
    if (manual) tell("正在检查更新…");
    const r = await api("release");
    localStorage.lastUpdate = Date.now();
    if (r.newer || manual) return workspace.update(r);
  } catch (e) {
    if (manual) tell(e.message || "无法检查更新，请稍后重试");
  }
}

function typeset(el) {
  renderMathInElement(el, {
    throwOnError: false,
    trust: false,
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false },
      { left: "\\(", right: "\\)", display: false },
      { left: "\\[", right: "\\]", display: true },
    ],
  });
}
/** @param {string[] | null} ids */
function dock(ids = null, q = "", selection = "", provider = "default") {
  if (!ids)
    ids =
      tab === 0 && selected
        ? [selected]
        : tab === 2
          ? [...chosen]
          : tab === 7
            ? Object.values(items)
                .filter((x) => x.course === course)
                .slice(0, 6)
                .map((x) => x.id)
            : [];
  const referenceIds = ids.filter((i) => items[i]).slice(0, 12);
  const selectedExcerpt = selection.slice(0, 4500);
  closeBox();
  return workspace.mentor(referenceIds, q, selectedExcerpt, provider);
}
/** @param {number} [i] */
function newSession(i) {
  if (activeChat) return;
  const list = read("sessions"),
    picked = i == null ? null : list.splice(i, 1)[0],
    old = localStorage.getItem(historyKey);
  if (old && savedRows.length)
    list.unshift({
      title: read("activeTitle", "") || savedRows[0].text.slice(0, 28),
      raw: old,
      at: Date.now(),
    });
  write("sessions", list.slice(0, 25));
  write("activeTitle", picked?.title || "");
  if (picked) localStorage.setItem(historyKey, picked.raw);
  else localStorage.removeItem(historyKey);
  loadConversation();
  closeBox();
  show(3);
}
function renameSession(i, value) {
  const list = read("sessions"),
    v = value.trim();
  if (v) {
    list[i].title = v;
    write("sessions", list);
    if (useDialog.getState().kind === "sessions") sessions();
  }
}
function removeSession(i) {
  let list = read("sessions");
  list.splice(i, 1);
  write("sessions", list);
  if (useDialog.getState().kind === "sessions") sessions();
}
function review(c) {
  if (!c) return modal("review");
  const ids = ["n", "g", "a", "f"].flatMap((k) =>
    all(k)
      .filter(
        (x) =>
          x.course === c &&
          (k !== "f" || /\.(pdf|pptx|docx|md|txt)$/i.test(x.name)),
      )
      .slice(0, k === "f" ? 6 : 2)
      .map((x) => x.id),
  );
  dock(
    ids,
    "结合公告、作业反馈和课件整理复习提纲，给出可核对的引用、练习题和未来七天计划。不要猜测考试范围。",
  );
}
async function saveDirectory(token, progress) {
  let root;
  try {
    root = await window.showDirectoryPicker({ mode: "readwrite" });
  } catch (e) {
    if (e.name !== "AbortError") tell("目录授权失败，可以改用 ZIP。");
    return;
  }

  const failed = [];
  let count = 0;
  try {
    const names = await api("manifest", { token });
    for (const [i, name] of names.entries()) {
      progress("正在保存 " + (i + 1) + "/" + names.length);
      try {
        let exists = true;
        try {
          await root.getFileHandle(name);
        } catch (e) {
          if (e.name === "NotFoundError") exists = false;
          else throw e;
        }
        if (exists) {
          failed.push(name + "（已存在，未覆盖）");
          continue;
        }
        const res = await fetch("/export/" + token + "/" + i);
        if (!res.ok) throw Error();
        const handle = await root.getFileHandle(name, { create: true });
        await res.body.pipeTo(await handle.createWritable());
        count++;
      } catch {
        failed.push(name + "（写入失败）");
      }
    }
    progress("已保存 " + count + " 项至 " + root.name);
    if (failed.length) tell(failed.join("；"));
  } catch (e) {
    tell(e.message);
  }
}
async function saveSettings({ enabled, hours, resident, login, minutes }) {
  hours = Math.max(1, Math.min(8760, hours));
  if (
    enabled &&
    (!("Notification" in window) ||
      (await Notification.requestPermission()) !== "granted")
  ) {
    throw Error("浏览器未允许通知。请在站点权限中开启，或取消勾选。");
  }

  if (resident && !minutes) throw Error("请选择后台同步间隔");
  if (resident || data.desktop?.enabled)
    data.desktop = await api("settings", {
      enabled: resident,
      login,
      minutes: minutes || 15,
      hours: hours,
    });
  localStorage.hours = threshold = hours;
  preferences = { minutes: minutes, notify: enabled };
  localStorage.setItem(
    historyKey + ".preferences",
    JSON.stringify(preferences),
  );
  scheduleSync();
  closeBox();
  tell("提醒设置已保存");
  notifyUpdates(data);
  return true;
}
function scheduleSync() {
  clearInterval(syncTimer);
  if (data.desktop?.enabled) {
    syncTimer = setInterval(async () => {
      if (
        !activeChat &&
        !useDialog.getState().kind &&
        !syncing &&
        [0, 1, 6, 7, 8, 9].includes(tab) &&
        !document.querySelector("input:focus,textarea:focus")
      ) {
        data = await api("state");
        items = data.items;

        show(tab);
      }
    }, 30000);
    return;
  }
  if (preferences.minutes && data.live)
    syncTimer = setInterval(async () => {
      if (activeChat || useDialog.getState().kind || syncing) return;
      try {
        await sync(false, false, true);
      } catch {
        tell("自动同步失败 · 请重试");
      }
    }, preferences.minutes * 60000);
}
function notifyUpdates(previous) {
  if (
    data.desktop?.enabled ||
    desktopMode ||
    !preferences?.notify ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  )
    return;
  const before = new Set(previous.news.map((n) => n.id + "@" + n.at));
  const updates = data.news.filter((n) => !before.has(n.id + "@" + n.at));
  const fresh = (data.courseUpdates || []).filter(
    (n) => !(previous.courseUpdates || []).some((old) => old.at === n.at),
  );
  if (fresh.length) {
    const n = fresh[0];
    const alert = new Notification(n.name, {
      body: n.summary,
      tag: historyKey + ".updates",
    });
    alert.onclick = () => {
      window.focus();
      jump(n.id);
    };
  }
  if (updates.length)
    new Notification("知课 · 课程更新", {
      body: "有 " + updates.length + " 条公告或评分更新",
      tag: historyKey + ".news",
    });
  const near = all("a").filter(
    (x) =>
      !x.submitted &&
      x.due &&
      Date.parse(x.due) > Date.now() &&
      Date.parse(x.due) - Date.now() <= threshold * 36e5,
  );
  const seen = JSON.parse(localStorage.getItem(historyKey + ".due") || "[]");
  const current = near.map((x) => x.id + "@" + x.due);
  const count = current.filter((k) => !seen.includes(k)).length;
  if (count)
    new Notification("知课 · 作业临期", {
      body: count + " 项未交作业将在 " + threshold + " 小时内截止",
      tag: historyKey + ".deadline",
    });
  localStorage.setItem(historyKey + ".due", JSON.stringify(current));
}

function checkLocalTodos() {
  if (!data.todos || data.desktop?.enabled || !historyKey) return;
  for (const t of Object.values(data.todos)) {
    const due = Date.parse(t.at || t.time.replace(" ", "T") + "+08:00");
    if (!Number.isFinite(due) || due > Date.now() || Date.now() - due >= 864e5)
      continue;
    const key = historyKey + ".todo." + t.id;
    if (localStorage.getItem(key) === String(due)) continue;
    tell("待办到时 · " + t.name);
    if (
      !desktopMode &&
      preferences.notify &&
      window.Notification?.permission === "granted"
    ) {
      const note = new Notification("知课 · 待办到时", {
        body: t.name,
        tag: key,
      });
      note.onclick = () => {
        window.focus();
        show(1);
      };
    }
    localStorage.setItem(key, String(due));
  }
}
setInterval(checkLocalTodos, 5000);

async function saveToSyncFolder(id, progress) {
  const f = items[id];
  if (
    !(await confirmAction(
      "请选择交大云盘客户端已同步的本地文件夹。保存后由客户端上传，请确认这份课程资料允许同步。",
    ))
  )
    return;
  let directory;
  try {
    directory = await window.showDirectoryPicker({
      mode: "readwrite",
      id: "canvasSync",
    });
  } catch (e) {
    if (e.name !== "AbortError")
      throw Error("无法打开同步目录，请下载原件后手动保存");
    return;
  }

  try {
    try {
      await directory.getFileHandle(f.name);
      throw Error("文件已存在，未覆盖。请另选目录。");
    } catch (e) {
      if (e.name !== "NotFoundError") throw e;
    }
    const res = await fetch("/file/" + id);
    if (!res.ok) throw Error("读取资料失败");
    const handle = await directory.getFileHandle(f.name, { create: true });
    await res.body.pipeTo(await handle.createWritable());
    progress("已保存到 " + directory.name + "，请在云盘客户端查看同步状态");
  } catch (e) {
    tell(e.message);
  }
}
function codexDock() {
  closeBox();
  write("engine", "codex");
  show(3);
}
async function enqueue(ids, cloud = false) {
  if (cloud && !(await api("storage")).cloud) {
    await storagePanel();
    return;
  }
  if (
    cloud &&
    !(await confirmAction(
      "将 " + ids.length + " 份资料写入交大云盘同步目录，确认有权上传？",
    ))
  )
    return;
  await api("queue", { ids, cloud });
  workspace.transfers();
}
function setDirectory(key, encoded) {
  // The desktop host reads the selected path back synchronously.
  const form = document.getElementById("storeForm");
  if (form && ["local", "cloud", "vault"].includes(key))
    form.elements[key].value = new TextDecoder().decode(
      Uint8Array.from(atob(encoded), (x) => x.charCodeAt(0)),
    );
}
// Only the native host handles /native/ routes. School sign-in stays in its own window.
const desktopMode = new URLSearchParams(location.search).get("desktop") === "1";
function campus(path) {
  if (workspace.native(path)) return;
  if (desktopMode) {
    location.assign("/native/" + path);
    return;
  }
  const parts = path.split("/");
  const url =
    path === "pan"
      ? "https://pan.sjtu.edu.cn/"
      : path === "recordings"
        ? "https://oc.sjtu.edu.cn/accounts/1/external_tools/3136?launch_type=global_navigation"
        : parts[0] === "video"
          ? `https://oc.sjtu.edu.cn/courses/${parts[1]}/external_tools/${parts[2]}`
          : null;
  if (url) window.open(url, "_blank", "noopener");
  else tell("请通过桌面启动器打开知课，或下载原件后在交大云盘中上传。");
}
async function retryExport(token) {
  pending = await api("retry", { token });
  displayPreview();
}
// Browser-only state is scoped to the Canvas account and this origin.
let historyKey,
  inlineId,
  savedCount = 0,
  savedRows = [],
  preferences,
  syncTimer;
function loadConversation() {
  useMessages.setState(({ revision }) => ({ revision: revision + 1 }));
  chatDraft = "";
  draft = null;
  checked = null;
  retryChat = null;
  expansion = null;
  historyKey = "canvas.chat.v1." + data.profile;
  const saved = JSON.parse(localStorage.getItem(historyKey) || "{}");
  savedRows = saved.rows || [];
  historyRows = savedRows.map((r) => ({ ...r, archived: true }));
  savedCount = historyRows.length;
  context = (saved.context || []).filter((i) => items[i]);
  next = saved.next || "";
  inlineId = context.includes(saved.inlineId) ? saved.inlineId : null;
  preferences = JSON.parse(
    localStorage.getItem(historyKey + ".preferences") ||
      '{"minutes":15,"notify":false}',
  );
  if (data.desktop?.enabled) threshold = data.desktop.hours;
  scheduleSync();
}
function saveConversation() {
  if (!historyKey) return;
  for (const row of historyRows.slice(savedCount)) {
    savedRows.push({ mine: !!row.mine, text: row.text.slice(0, 9000) });
  }
  savedCount = historyRows.length;
  savedRows = savedRows.slice(-60);
  try {
    localStorage.setItem(
      historyKey,
      JSON.stringify({ rows: savedRows, context, next, inlineId }),
    );
  } catch {
    tell("本机存储空间不足，未保存本次对话");
  }
}
async function clearConversation() {
  if (
    activeChat ||
    !(await confirmAction(
      "清空这台设备上当前账户的对话和上下文？不会删除待办或课程文件。",
    ))
  )
    return;
  historyRows = [];
  savedRows = [];
  savedCount = 0;
  context = [];
  inlineId = null;
  draft = null;
  checked = null;
  next = "";
  chatDraft = "";
  expansion = null;
  retryChat = null;
  localStorage.removeItem(historyKey);
  write("activeTitle", "");
  redrawChat();
}
function checkHere(file) {
  const id = inlineId;
  if (!file || activeChat) return;
  const task = async (request) => {
    draft = null;
    if (items[id].pending) {
      progress("正在提取作业要求…");
      items[id] = await request("analyze", { id });
    }
    progress("正在核对 " + file.name);
    const form = new FormData();
    form.append("id", id);
    form.append("file", file);
    const result = await request("check", form);
    selected = id;
    checked = result;
    draft = result.draft;
    const failed = result.results.filter((x) => x[1] === "未通过").length;
    const unknown = result.results.filter((x) => x[1] === "无法确定").length;
    historyRows.push({
      text:
        file.name +
        " · 共 " +
        result.results.length +
        " 项，" +
        failed +
        " 项未通过，" +
        unknown +
        " 项待核对。",
    });
  };
  const retry = () => runChat(task, retry);
  retry();
}
async function requirements(ids, request) {
  for (const [i, id] of ids.entries()) {
    progress(
      "正在提取要求 " + (i + 1) + "/" + ids.length + " · " + items[id].name,
    );
    try {
      if (items[id].pending) items[id] = await request("analyze", { id });
      const x = items[id];
      historyRows.push({
        text:
          x.name + "\n" + (x.rules || []).map((r) => r.join(" ")).join("\n"),
        requirement: id,
      });
    } catch (e) {
      if (e.name === "AbortError") throw e;
      historyRows.push({
        text: items[id].name + "：提取失败，" + e.message,
        ids: [id],
      });
    }
    redrawChat();
  }
}
function inlineCheck(id) {
  if (activeChat || !items[id]) return;
  inlineId = selected = id;
  context = [id];
  saveConversation();
  redrawChat();
}
async function composeAnswer(question, ids) {
  progress("正在依据课程原文回答…");
  let refs = [],
    text = "";
  const signal = AbortSignal.any([
    activeChat.controller.signal,
    AbortSignal.timeout(120000),
  ]);
  const body = { staged: true, q: question, ids };
  function receive(event) {
    if (event.refs) refs = event.refs;
    if (event.text) {
      text += event.text;
      activeChat.partial = text;
      redrawChat();
    }
  }
  await workspace.stream("answer", body, signal, receive);
  const cited = [...text.matchAll(/〔(\d+)〕/g)].map((m) => Number(m[1]));
  if (
    refs.length &&
    (!cited.length || cited.some((n) => n < 1 || n > refs.length))
  ) {
    text += "\n引用编号不完整，请展开下方原文复核。";
  }
  historyRows.push({ text, refs, markdown: true });
}
async function followSearch(r) {
  if (!context.length) return;
  if (r.steps?.includes("answer")) await composeAnswer(r.query, context);
  const op = r.steps?.find((k) => ["merge", "download", "summary"].includes(k));
  if (op && tab === 3)
    await prepare(op, context, { folder: "复习资料", topic: r.query });
}
async function codexChat(q) {
  const courses = !!useMessages.getState().allowCourses;
  const history = savedRows.slice(-8).map((x) => ({
    role: x.mine ? "user" : "assistant",
    text: x.text.slice(0, 1800),
  }));
  if (
    !(await confirmAction(
      "发送本次问题" +
        (history.length ? "和最近 " + history.length + " 条对话" : "") +
        "给 Codex？" +
        (courses
          ? "本次允许查询课程、作业截止时间、公告和课件标题。"
          : "不读取课程。"),
    ))
  )
    return;
  chatDraft = "";
  historyRows.push({ text: q, mine: true });
  const task = async () => {
    const key = crypto.randomUUID(),
      signal = activeChat.controller.signal;
    activeChat.partial = "";
    const stream = workspace.stream;
    await stream(
      "codexChat",
      { q, history, courses, key, consent: true },
      signal,
      (f) => {
        if (f.phase) progress(f.phase);
        if (f.delta) {
          activeChat.partial += f.delta;
          progress("Codex 正在回答…");
        }
      },
    );
    historyRows.push({ text: activeChat.partial, markdown: true });
  };
  return runChat(task, () => runChat(task));
}
let activeChat = null,
  retryChat = null,
  chatDraft = "",
  expansion = null;
async function runChat(task, retry) {
  if (activeChat) return;
  retryChat = null;
  const controller = new AbortController(),
    start = Date.now();
  activeChat = { controller, phase: "正在思考…" };
  redrawChat();
  const tick = setInterval(() => {
    activeChat.seconds = Math.floor((Date.now() - start) / 1000);
    redrawChat();
  }, 1000);
  async function request(action, body) {
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(120000),
    ]);
    const result = await api(action, body, signal);
    signal.throwIfAborted();
    return result;
  }
  try {
    await task(request);
  } catch (e) {
    const msg = controller.signal.aborted
      ? "已停止等待。"
      : e.name === "TimeoutError"
        ? "等待超时，请稍后重试。"
        : e instanceof TypeError
          ? "无法连接助手，请检查本机服务。"
          : e.message;
    historyRows.push({ text: msg, error: true });
    retryChat = retry;
  } finally {
    clearInterval(tick);
    activeChat = null;
    saveConversation();
    redrawChat();
  }
}
function reply(r) {
  context = r.ids.filter((id) => items[id]);
  next = ops[r.next] || (r.next === "check" ? "检查" : "");
  const message = r.message || (!context.length ? "未找到相关结果" : "");
  historyRows.push({
    message,
    text: [message, ...context.map((id) => items[id].name)].join("\n"),
    ids: context,
    hits: r.hits,
  });
}
async function rank(r, request) {
  progress("正在匹配资料并生成摘要…");
  const hits = await request("rank", {
    staged: true,
    ids: r.scope,
    q: r.query,
  });
  const failed = r.scope.filter((i) => items[i]?.error).length;
  reply({
    hits,
    ids: [...new Set(hits.map((h) => h[0]))],
    message:
      (hits.length ? "检索结果" : "没有匹配内容") +
      (failed ? " · " + failed + " 份未能解析" : ""),
  });
}
function expandSearch() {
  const r = expansion;
  if (!r || activeChat) return;
  expansion = null;
  const task = async (request) => {
    for (const [j, id] of r.remaining.entries()) {
      if (items[id]?.indexed) continue;
      progress(
        "正在建立索引 " +
          (j + 1) +
          "/" +
          r.remaining.length +
          " · " +
          items[id].name,
      );
      const state = await request("index", { ids: [id] });
      items[id] = state.items[id];
    }
    await rank(r, request);
    await followSearch(r);
  };
  const retry = () => runChat(task, retry);
  retry();
}
async function ask(q, selectedRefs = []) {
  q = q.trim();
  if (activeChat || !q) return;
  if (selectedRefs.length) {
    const provider = read("engine", "default"),
      ids = selectedRefs.slice();
    if (
      provider === "codex" &&
      !(await confirmAction(
        "将问题和选中的 " + ids.length + " 份资料发送给 Codex？",
      ))
    )
      return;
    chatDraft = "";
    inlineId = null;
    expansion = null;
    context = ids;
    historyRows.push({ text: q, mine: true });
    const task = async (request) => {
      const key = crypto.randomUUID();
      if (provider === "codex")
        activeChat.controller.signal.addEventListener(
          "abort",
          () => api("codex", { op: "cancel", key }).catch(() => {}),
          { once: true },
        );
      const r = await request("tutor", {
        q,
        ids,
        provider,
        key,
        consent: provider === "codex",
      });
      historyRows.push({ text: r.answer, markdown: true, refs: r.refs });
    };
    const retry = () => runChat(task, retry);
    return retry();
  }
  if (read("engine", "default") === "codex") return codexChat(q);
  chatDraft = "";
  expansion = null;
  inlineId = null;
  const input = {
    q: next && /^第/.test(q) ? next + q : q,
    context,
    staged: true,
  };
  historyRows.push({ text: q, mine: true });
  const task = async (request) => {
    const r = await request("chat", input);
    if (r.op === "skill") {
      editSkill(r.draft);
      return;
    }
    if (r.op === "run") {
      await request("run", { name: r.name });
      await taskCenter(true);
      return;
    }
    if (r.op === "answer") {
      await composeAnswer(q, r.ids);
      return;
    }
    if (r.steps?.includes("requirements")) {
      reply(r);
      redrawChat();
      await requirements(context, request);
      return;
    }
    if (r.scope) {
      if (r.remaining.length) {
        expansion = r;
        reply({
          ...r,
          message:
            "已查文件名和 " +
            (r.scope.length - r.remaining.length) +
            " 份已索引正文。其余资料首次检索需要下载和解析。",
        });
        redrawChat();
        if (
          !context.length &&
          r.steps?.includes("answer") &&
          (data.rag || data.model !== "本地规则") &&
          r.scope.length > r.remaining.length
        ) {
          await rank(
            { ...r, scope: r.scope.filter((i) => !r.remaining.includes(i)) },
            request,
          );
        }
        await followSearch(r);
        return;
      }
      if ((data.rag || data.model !== "本地规则") && r.scope.length) {
        await rank(r, request);
        await followSearch(r);
        return;
      }
    }
    if (r.op === "ask" && !r.next) {
      historyRows.push({ text: r.message || "" });
      return;
    }
    const id = r.ids[0];
    if (id && r.op === "todo" && items[id]?.pending) {
      progress("正在提取公告时间和地点…");
      items[id] = await request("analyze", { id });
    }
    reply(r);
    if (r.scope) await followSearch(r);
    if (!id || tab !== 3) return;
    if (r.op === "todo") await todo(id);
    if (r.op === "delete") await deleteTodo(id);
    if (["check", "submit"].includes(r.op)) {
      selected = id;
      if (r.op === "submit" && draft?.id === id) await submitDraft();
      else {
        inlineId = id;
      }
    }
    if (["merge", "download", "summary"].includes(r.op)) {
      chosen = context.slice();
      await prepare(r.op, chosen, { folder: "复习资料", topic: q });
    }
  };
  const retry = () => runChat(task, retry);
  await retry();
}

export {
  connections,
  enterCourse,
  enqueue,
  rules,
  typeset,
  sessions,
  storagePanel,
  syncSettings,
  privacy,
  checkRelease,
  exportCal,
  addEvent,
  removeEvent,
  openPlan,
  campus,
  tell,
  newSession,
  renameSession,
  removeSession,
  jump,
  sync,
  todo,
  deleteTodo,
  gradeCalc,
  api,
  read,
  write,
  items,
  data,
  tab,
  historyKey,
  fmt,
  all,
  courses,
  desktopMode,
  videoCourse,
  saveSettings,
  saveDirectory,
  saveToSyncFolder,
  codexDock,
  inlineCheck,
  checkHere,
  expandSearch,
  submitDraft,
  retryExport,
  explain,
  select,
  activeChat,
  clearConversation,
  ask,
  prepare,
  dock,
  show,
  previewFile,
  review,
};
let videoCourse = "";
export function initialize(host) {
  workspace = host;
  Object.assign(window, { tell, campus, setDirectory });
  tab = workspace.initial;
  sync(false, true)
    .then(() => workspace.ready(data))
    .catch((e) => {
      workspace.failed();
      tell(e.message);
    });
}

export const study = {
  select(id) {
    selected = id;
  },
  choose(ids) {
    chosen = ids;
  },
  label(ids) {
    chosen = ids;
    editLabels();
  },
  day(date, c) {
    dateFocus = new Date(date + "T12:00");
    calCourse = c;
  },
  lessons(rows) {
    events = rows;
  },
  video(name) {
    videoCourse = name;
    show(4);
  },
  session(engine) {
    write("engine", engine);
    redrawChat();
  },
  route(i, name = "") {
    if (i === 7 && course !== name) {
      course = name;
    }
    show(i);
  },
  async review(token) {
    pending = await api("preview", { token });
    displayPreview();
  },
  calendar(rows) {
    write("events", read("events").concat(rows));
    dateFocus = new Date(rows[0].due);
    workspace.date(day(dateFocus));
    calCourse = "";
    show(8);
  },
  history(row) {
    write("answers", [row, ...read("answers")].slice(0, 30));
  },
};
