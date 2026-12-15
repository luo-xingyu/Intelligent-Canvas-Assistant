const $ = (id) => document.getElementById(id),
  esc = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const tabs = [
    "作业中心",
    "通知与待办",
    "课程资料",
    "对话助手",
    "课程录屏",
    "交大云盘",
    "学习概览",
    "我的课程",
    "学习日历",
    "成绩与反馈",
    "传输任务",
    "设置",
  ],
  ops = {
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
function tell(msg) {
  clearTimeout(timer);
  $("toast").hidden = false;
  $("toast").textContent = msg;
  timer = setTimeout(() => ($("toast").hidden = true), 3800);
}

const api = workspace.api;
function renderForm(target, html) {
  if (!target) return modal(html);
  if (!target.isConnected) return;
  target.innerHTML = html + '<p class="bad" role="alert" id="formError"></p>';
  workspace.controls(target);
}
window.onunhandledrejection = (e) => {
  let msg = e.reason.message || "连接失败";
  if ($("box").open && $("err")) $("err").textContent = msg;
  else tell(msg);
};
function modal(html) {
  $("box").innerHTML =
    '<button class="dialogExit" data-testid="close-dialog" aria-label="关闭窗口" onclick="closeBox()">×</button>' +
    html +
    '<p class="bad" id="err"></p>';
  workspace.controls($("box"));
  if (!$("box").open) $("box").showModal();
}
function closeBox() {
  $("box").close();
}
function privacy() {
  modal(
    "<h2>模型与隐私</h2><p>" +
      esc(data.model) +
      '</p>启用 AI 后，提取要求或预填待办时发送对应作业说明、要求附件或公告与发布时间；自查发送条件和草稿片段；检索与摘要发送相应课程片段；对话发送当前问题和上轮标题；综合问答附带最多 12 条相关片段。最近 60 条对话以纯文本保存在本机，可在对话页清空。令牌仅保存在本机 .env。缓存及草稿位于 data 目录。<hr><button onclick="closeBox()">知道了</button>',
  );
}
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
const src = (x) =>
  x.url && /^https:\/\//.test(x.url)
    ? '<a target="_blank" rel="noopener" href="' +
      esc(x.url) +
      '">Canvas 原文 ↗</a>'
    : "<button onclick=\"event.stopPropagation();original('" +
      x.id +
      "')\">查看原文</button>";
function original(id) {
  let x = items[id];
  modal(
    "<h3>" +
      esc(x.name) +
      "</h3><pre>" +
      esc(x.body) +
      '</pre><button onclick="closeBox()">关闭</button>',
  );
}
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
  $("stamp").textContent = "上次同步 " + fmt(data.synced);

  $("toast").hidden = true;
  if (
    !auto ||
    (!activeChat &&
      !$("box").open &&
      [0, 1, 6, 7, 8, 9].includes(tab) &&
      !document.querySelector("input:focus,textarea:focus"))
  )
    show(tab);
}
function show(i) {
  tab = i;
  workspace.chat(!!activeChat, context.length);
  workspace.page(i, data, courses(), course, selected);
  const render = {
    1: news,
    3: chat,
    4: recordingPage,
    5: cloudPage,
    9: grades,
  }[i];
  $("view").innerHTML = render ? render() : "";
  workspace.controls($("view"));
  if (i === 3) {
    document
      .querySelectorAll("#history .markdown-answer")
      .forEach((el) => workspace.markdown(el, el.textContent));
    const history = $("history"),
      card = history.querySelector(".review-card");
    history.scrollTop =
      card && !activeChat
        ? card.getBoundingClientRect().top - history.getBoundingClientRect().top
        : history.scrollHeight;
  }
}
function select(id) {
  selected = id;
  show(0);
}
async function analyze(id, btn) {
  if (btn) {
    btn.disabled = true;
    btn.textContent = "提取中…";
  }
  try {
    items[id] = await api("analyze", { id });
    return items[id];
  } finally {
    if (btn) show(tab);
  }
}
function uploadChoice(handler) {
  return `<label class="upload-label"><span>选择草稿并自查</span><input id="upload" type="file" ${activeChat && handler === "checkHere" ? "disabled" : ""} onchange="${handler}(this.files[0])"></label>`;
}
function ruleField([k, v, s] = ["内容", "", "手动添加"]) {
  return `<div class="bar ruleField"><select aria-label="类型">${[...new Set([k, "格式", "命名", "篇幅", "章节", "内容"])].map((t) => `<option>${esc(t)}</option>`).join("")}</select><input class="grow" style="width:180px;margin:0" value="${esc(v)}" data-source="${esc(s)}" placeholder="填写检查条件"><button onclick="this.parentNode.remove()">删除</button></div>`;
}
function rules() {
  modal(
    `<h2>调整自查条件</h2><p>只影响本机的草稿检查。格式填扩展名，命名填正则，篇幅可填“6 页以内”。</p><div id="rules">${(items[selected].rules || []).map(ruleField).join("")}</div><div class="bar"><button onclick="$('rules').insertAdjacentHTML('beforeend',ruleField())">＋ 添加条件</button><button class="primary" onclick="editRules()">预览修改</button><button onclick="closeBox()">取消</button></div>`,
  );
}
function editRules() {
  const rules = [...document.querySelectorAll(".ruleField")].map((row) => {
    const field = row.querySelector("input");
    return [
      row.querySelector("select").value,
      field.value.trim(),
      field.dataset.source,
    ];
  });
  if (rules.some((x) => !x[1]))
    return ($("err").textContent = "请补全或删除空白条件");
  prepare("rules", [selected], { rules });
}
function locate(j) {
  const text = checked.results[j][2];
  const n = checked.parts.findIndex(
    ([l, t]) => text.startsWith(l) && t.includes(text.slice(l.length).trim()),
  );
  if (n < 0) return tell("未找到精确位置");
  $("evidence").open = true;
  const target = $("part" + n);
  target.scrollIntoView({ block: "center" });
  target.style.background = "#fff0dc";
}
function report() {
  return `<h3>${esc(draft.name)}</h3>${esc(checked.error)}${checked.results.map(([k, s, e], j) => `<div class="line"><em class="${s == "通过" ? "" : "hot"}">${s}</em> ${esc(k)}<small>${k === "截止时间" && Date.parse(e) ? fmt(e) : esc(e)} ${esc(checked.advice?.[j])} ${checked.parts.some(([l]) => e.startsWith(l)) ? '<button onclick="locate(' + j + ')">定位</button>' : ""}</small></div>`).join("")}<details id="evidence"><summary>查看草稿原文</summary>${checked.parts.map(([l, t], j) => `<p id="part${j}">` + esc(l + " " + t) + "</p>").join("")}</details><button class="primary" onclick="submitDraft()">预览提交</button>`;
}
function submitDraft() {
  return prepare("submit", [draft.id], { version: draft.version });
}
function news() {
  return `<div class="grid"><div><div class="row"><strong>课程动态</strong>${data.live ? "" : '<button onclick="sync(true)">模拟公告与评分更新</button>'}</div>${data.news
    .map((n) => {
      let x = items[n.id];
      return `<article><small>${esc(x.course)} · ${x.kind == "g" ? "评分" : "公告"}${n.before ? "更新" : "发布"} · ${fmt(n.before ? n.at : x.posted || x.version || n.at)}</small><h3>${esc(x.name)}</h3>${Object.entries(
        n.changes || {},
      )
        .map(
          ([k, [a, b]]) =>
            "<small>" +
            esc(k + "：" + (a || "空") + " → " + (b || "空")) +
            "</small>",
        )
        .join(
          "",
        )}${n.before && !Object.keys(n.changes || {}).length ? "<del>" + esc(n.before) + "</del>" : ""}<p class="notice-body">${esc(n.body)}</p>${esc(x.error)}<div class="row">${src(x)}${x.kind == "n" && n.body == x.body ? '<button class="primary" onclick="todo(\'' + x.id + "')\">" + (data.todos[x.id] ? "更新待办" : "设置待办") + "</button>" : ""}</div></article>`;
    })
    .join("")}</div><div class="panel"><h2>我的待办</h2>${
    Object.values(data.todos)
      .map(
        (t) =>
          `<div class="line" id="todo-${t.id}"><strong>${esc(t.name)}</strong><p>${esc(t.time + " · " + t.place)}</p>${esc(t.action)}<div class="bar">${items[t.source] ? src(items[t.source]) : ""}<em>${t.syncedCanvas ? "已同步 Canvas" : "仅本机"}</em><button onclick="todo('${t.source}')">修改时间与同步</button><button onclick="deleteTodo('${t.source}')">删除</button></div></div>`,
      )
      .join("") || "从公告中添加第一条待办。"
  }</div></div>`;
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
  const value = (old?.time || x.time || "").replace(" ", "T").slice(0, 16);
  modal(`<h2>${esc(x.name)}</h2><label>提醒时间 · 北京时间<input type="datetime-local" required id="t0" value="${esc(value)}" onchange="timeHint()"></label>
 <div class="bar"><button onclick="quickDate(0)">今天</button><button onclick="quickDate(1)">明天</button><button onclick="quickDate(0,10)">10 分钟后</button></div><p id="dateHint"></p>
 <label>地点<input id="t1" value="${esc(old?.place || x.place || "")}" placeholder="可选"></label>
 <label>要做什么<input id="t2" value="${esc(old?.action || x.action || x.name)}"></label>
 ${data.live ? `<label><input type="checkbox" id="toCanvas" ${old?.remote ? "checked" : ""}> 同时${old?.remote ? "更新" : "创建"} Canvas 个人待办</label><small>取消勾选只保存到本机。</small>` : "<small>演示模式 · 仅保存到本机</small>"}
 <p>${data.desktop?.enabled ? "后台到点提醒已开启，请保持服务运行。" : desktopMode ? "当前仅在应用内提醒。关窗后仍需提醒，请在「同步与提醒」开启后台常驻通知。" : preferences?.notify ? "浏览器提醒已开启，请保持网页打开。" : "当前仅网页内提醒，关闭页面后请开启后台常驻通知。"}</p>
 <button class="primary" onclick="planTodo('${id}')">预览待办</button> <button onclick="closeBox()">取消</button>`);
  timeHint();
}
function quickDate(days, minutes = 0) {
  const iso = new Date(
    Date.now() + (8 + 24 * days) * 36e5 + minutes * 60000,
  ).toISOString();
  $("t0").value =
    iso.slice(0, 11) +
    (minutes ? iso.slice(11, 16) : $("t0").value.slice(11, 16) || "18:00");
  timeHint();
}
function timeHint() {
  const value = $("t0").value,
    delta = Date.parse(value + "+08:00") - Date.now();
  $("dateHint").textContent = !value
    ? "请选择完整日期和时间"
    : delta < 0
      ? "时间已过，请重新选择"
      : value.replace("T", " ") +
        " · " +
        (delta > 864e5
          ? Math.floor(delta / 864e5) + " 天后"
          : Math.ceil(delta / 60000) + " 分钟后");
  $("dateHint").className = delta < 0 || delta > 180 * 864e5 ? "bad" : "muted";
}
function planTodo(id) {
  if (!($("t0").value && Date.parse($("t0").value + "+08:00") > Date.now()))
    return ($("err").textContent = "请选择未来的提醒时间");
  return prepare("todo", [id], {
    time: $("t0").value.replace("T", " "),
    place: $("t1").value.trim() || "未指定",
    action: $("t2").value.trim(),
    syncCanvas: !!$("toCanvas")?.checked,
  });
}
function deleteTodo(id) {
  const t = data.todos[id];
  if (!t.remote) return prepare("delete", [id], {});
  modal(
    `<h2>删除待办</h2><p>${esc(t.name)}</p><label><input id="removeRemote" type="checkbox"> 同时删除 Canvas 个人待办</label><div class="bar"><button onclick="prepare('delete',['${id}'],{syncCanvas:$('removeRemote').checked})">预览删除</button><button onclick="closeBox()">取消</button></div>`,
  );
}
function fileLink(f, l = "") {
  return `<button class="fileOp" onclick="previewFile('${f.id}',${Number(l.match(/\d+/)?.[0] || 1)})">${esc(f.name)} · 预览</button>`;
}
async function previewFile(id, page = 1) {
  return workspace.preview(
    all("f").map((x) => x.id),
    id,
    page,
  );
}
function snippets(x, rows) {
  return (rows || [])
    .filter((h) => h[0] == x.id)
    .map(
      ([, l, t, s, b]) =>
        `<div class="line"><strong>${esc(b)}</strong><p>${esc(t)}</p><small>${esc(l)} · ${fileLink(x, l)} ${l ? `<button data-loc="${esc(l)}" data-piece="${esc(t)}" onclick="excerpt('${x.id}',this.dataset.loc,this.dataset.piece)">定位片段</button>` : ""}</small></div>`,
    )
    .join("");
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
$("box").oncancel = () => {
  if (pending) cancel();
};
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
  if (["submit", "rules"].includes(op)) draft = null;
  data = await api("state");
  items = data.items;
  let msg =
    "<strong>" +
    ops[op] +
    (r.失败?.length ? " · 部分失败" : " · 完成") +
    "</strong><pre>" +
    esc(explain(r)) +
    "</pre>" +
    (r.zip ? '<a href="/zip/' + r.zip + '">保存 ZIP 至本地 ↗</a> ' : "") +
    (op == "todo"
      ? '<button onclick="closeBox();show(1)">查看待办</button> '
      : "");
  historyRows.push(msg);
  saveConversation();
  if (r.failedIds?.length)
    msg += `<button onclick="retryExport('${r.zip}')">仅重试失败项</button>`;
  if (r.zip) msg += cloudAction(r.zip);
  if (r.zip && window.showDirectoryPicker)
    msg += `<button onclick="saveDirectory('${r.zip}',this)">选择目录并保存文件</button> `;
  show(tab);
  modal(msg + '<button onclick="closeBox()">关闭</button>');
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
