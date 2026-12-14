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
const tabs = ["作业中心", "通知与待办", "课程资料", "对话助手"],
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
  tab = 0,
  selected,
  draft,
  checked,
  chosen = [],
  context = [],
  historyRows = [],
  next = "",
  filters = ["", "", ""],
  hits = null,
  query = "",
  timer,
  threshold = Number(localStorage.hours || 48);
function tell(msg) {
  clearTimeout(timer);
  $("toast").hidden = false;
  $("toast").textContent = msg;
  timer = setTimeout(() => ($("toast").hidden = true), 3800);
}
async function api(action, obj = {}, signal) {
  const form = obj instanceof FormData;
  const r = await fetch("/api/" + action, {
    signal,
    method: "POST",
    headers: {
      "X-Canvas": "local",
      ...(form ? {} : { "Content-Type": "application/json" }),
    },
    body: form ? obj : JSON.stringify(obj),
  });
  if (!r.headers.get("content-type")?.includes("application/json"))
    throw Error("助手服务异常（" + r.status + "），请稍后重试。");
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "请求失败");
  return d;
}
window.onunhandledrejection = (e) => {
  let msg = e.reason.message || "连接失败";
  if ($("box").open) $("err").textContent = msg;
  else tell(msg);
};
function modal(html) {
  $("box").innerHTML = html + '<p class="bad" id="err"></p>';
  if (!$("box").open) $("box").showModal();
}
function closeBox() {
  $("box").close();
}
function privacy() {
  modal(
    "<h2>模型与隐私</h2><p>" +
      esc(data.model) +
      '</p>配置 API_KEY 后，提取要求或预填待办时发送对应作业说明、要求附件或公告与发布时间；自查发送条件和草稿片段；检索与摘要发送相应课程片段；对话发送当前问题和上轮标题；综合问答附带最多 12 条相关片段。最近 60 条对话以纯文本保存在此浏览器，可在对话页清空。令牌仅保存在本机 .env。缓存及草稿位于 data 目录。<hr><button onclick="closeBox()">知道了</button>',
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
  const previous = data;
  if (!auto) tell("正在读取课程…");
  try {
    data = await api(init ? "state" : "sync", { update });
  } finally {
    syncing = false;
  }

  items = data.items;
  if (init) loadConversation();
  if (data.profile) notifyUpdates(init ? data : previous);
  chosen = chosen.filter((i) => items[i]);
  context = context.filter((i) => items[i]);
  if (!auto) hits = null;
  if (inlineId && !items[inlineId]) inlineId = null;
  $("stamp").textContent = "上次同步 " + fmt(data.synced);
  $("mode").textContent =
    (data.live ? "● Canvas 在线" : "● 演示课程") + " · " + data.model;
  $("toast").hidden = true;
  if (
    !auto ||
    (!activeChat &&
      !$("box").open &&
      tab <= 1 &&
      !document.querySelector("input:focus,textarea:focus"))
  )
    show(tab);
  if (init && location.hash.startsWith("#review=")) {
    pending = await api("preview", { token: location.hash.slice(8) });
    displayPreview();
  }
}
function show(i) {
  tab = i;
  $("title").textContent = tabs[i];
  $("nav").innerHTML = tabs
    .map(
      (t, j) =>
        `<button class="${i === j ? "active" : ""}" onclick="show(${j})"><b>${["▤", "◷", "▱", "◇"][j]}</b>${t}</button>`,
    )
    .join("");
  $("view").innerHTML = [assignments, news, library, chat][i]();
  if (i === 3) {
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
  if (innerWidth < 950) $("detail").scrollIntoView();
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
function assignments() {
  let rows = all("a").sort(
    (a, b) =>
      Number(!!a.submitted) - Number(!!b.submitted) ||
      Number(!!a.due && Date.parse(a.due) < Date.now()) -
        Number(!!b.due && Date.parse(b.due) < Date.now()) ||
      new Date(a.due || "2099") - new Date(b.due || "2099"),
  );
  let a = items[selected] || rows[0];
  if (!a) return "暂无作业";
  selected = a.id;
  return `<div class="grid"><div><div class="row"><strong>待提交 · ${rows.filter((x) => !x.submitted).length}</strong><label>临期提醒 <input style="width:80px" type="number" min="1" value="${threshold}" onchange="localStorage.hours=threshold=Math.max(1,+this.value);show(0)"> 小时</label></div>${rows
    .map((x) => {
      let h = (new Date(x.due) - Date.now()) / 36e5;
      return `<article class="${x.id === selected ? "pick" : ""}" onclick="select('${x.id}')"><div class="row"><small>${esc(x.course)}</small><em class="${!x.submitted && x.due && h < threshold ? "hot" : ""}">${x.submitted ? "已提交" : !x.due ? "未提交" : h < 0 ? "已逾期" : "剩余 " + Math.ceil(h) + " 小时"}</em></div><h3>${esc(x.name)}</h3><small>截止　${fmt(x.due)}　${x.submitted ? "已交于 " + fmt(x.submitted) : "未提交"}</small></article>`;
    })
    .join("")}</div>
 <div id="detail" class="panel"><div class="row"><small>${esc(a.course)}</small>${src(a)}</div><h2>${esc(a.name)}</h2>
 ${a.deadline && Date.parse(a.deadline) != Date.parse(a.due) ? '<p class="bad">日期冲突：说明 ' + esc(a.deadline) + " / 平台 " + esc(a.due) + "</p>" : ""}
 ${a.attachments.map((i) => (items[i] ? fileLink(items[i]) : "附件未收录")).join(" ")}<p class="bad">${esc(a.error)}${a.missing?.length ? " 附件解析不完整，请核对原文" : ""}</p>
 <details><summary>查看作业说明</summary><p>${esc(a.body)}</p></details>
 ${a.pending ? `<button class="primary" onclick="analyze('${a.id}',this)">提取说明和附件要求</button>` : ""}
 <div class="row"><strong>提交要求</strong><button onclick="rules()">修订清单</button></div>
 ${(a.rules || []).map(([k, v, s]) => `<div class="line"><em>${esc(k)}</em>　${esc(v)}<small>${esc(s)}</small></div>`).join("")}
 <hr><h3>提交前自查</h3><input id="upload" type="file" onchange="inspect(this.files[0])">
 ${data.live ? "" : '<small>示例草稿： <a href="/sample/0">命名错误</a> · <a href="/sample/1">缺少章节</a> · <a href="/sample/2">完整版本</a></small>'}
 <div id="checks">${draft?.id == a.id ? report() : ""}</div></div></div>`;
}
function rules() {
  modal(
    '<h3>修订清单</h3>每行：类型｜条件｜来源。命名使用正则表达式。<textarea rows="10" id="rules">' +
      esc((items[selected].rules || []).map((r) => r.join("｜")).join("\n")) +
      '</textarea><button onclick="editRules()">预览修改</button> <button onclick="closeBox()">取消</button>',
  );
}
function editRules() {
  prepare("rules", [selected], {
    rules: $("rules")
      .value.split("\n")
      .filter(Boolean)
      .map((l) => l.split("｜")),
  });
}
async function inspect(file) {
  if (!file) return;
  let f = new FormData();
  f.append("file", file);
  f.append("id", selected);
  draft = null;
  $("checks").textContent = "正在核对…";
  const id = selected;
  try {
    if (items[id].pending) await analyze(id);
    checked = await api("check", f);
  } catch (e) {
    show(tab);
    throw e;
  }
  if (id !== selected || tab !== 0) return;
  draft = checked.draft;
  show(0);
  $("checks").scrollIntoView();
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
  return `<h3>${esc(draft.name)}</h3>${esc(checked.error)}${checked.results.map(([k, s, e], j) => `<div class="line"><em class="${s == "通过" ? "" : "hot"}">${s}</em> ${esc(k)}<small>${k === "截止时间" && Date.parse(e) ? fmt(e) : esc(e)} ${esc(checked.advice?.[j])} ${checked.parts.some(([l]) => e.startsWith(l)) ? '<button onclick="locate(' + j + ')">定位</button>' : ""}</small></div>`).join("")}<details id="evidence"><summary>查看草稿原文</summary>${checked.parts.map(([l, t], j) => `<p id="part${j}">` + esc(l + " " + t) + "</p>").join("")}</details><button class="primary" onclick="submitDraft()">准备提交</button>`;
}
function submitDraft() {
  return prepare("submit", [draft.id], { version: draft.version });
}
function news() {
  return `<div class="grid"><div><div class="row"><strong>课程动态</strong>${data.live ? "" : '<button onclick="sync(true)">模拟公告与评分更新</button>'}</div>${data.news
    .map((n) => {
      let x = items[n.id];
      return `<article><small>${esc(x.course)} · ${x.kind == "g" ? "评分" : "公告"}${n.before ? "更新" : "发布"} · ${fmt(n.before ? n.at : x.posted || x.version || n.at)}</small><h3>${esc(x.name)}</h3>${n.before ? "<del>" + esc(n.before) + "</del>" : ""}<p class="notice-body">${esc(n.body)}</p>${esc(x.error)}<div class="row">${src(x)}${x.kind == "n" && n.body == x.body ? '<button class="primary" onclick="todo(\'' + x.id + "')\">" + (data.todos[x.id] ? "更新待办" : "设置待办") + "</button>" : ""}</div></article>`;
    })
    .join("")}</div><div class="panel"><h2>我的待办</h2>${
    Object.values(data.todos)
      .map(
        (t) =>
          `<div class="line" id="todo-${t.id}"><strong>${esc(t.name)}</strong><p>${esc(t.time + " · " + t.place)}</p>${esc(t.action)}<div class="bar">${items[t.source] ? src(items[t.source]) : ""}<button onclick="prepare('delete',['${t.source}'],{})">删除</button></div></div>`,
      )
      .join("") || "从公告中添加第一条待办。"
  }</div></div>`;
}
async function todo(id) {
  let x = items[id];
  if (x.pending) {
    tell("正在提取公告事项…");
    x = await analyze(id);
  }
  modal(
    `<h2>${esc(x.name)}</h2>${["时间", "地点", "行动要求"].map((k, i) => k + '<input id="t' + i + '" value="' + esc(x[["time", "place", "action"][i]]) + '">').join("")}<button onclick="prepare('todo',['${id}'],{time:$('t0').value,place:$('t1').value,action:$('t2').value})">预览待办</button> <button onclick="closeBox()">取消</button>`,
  );
}
function fileLink(f, l = "") {
  return `<a target="_blank" href="/file/${f.id}#page=${l.match(/\d+/)?.[0] || 1}">${esc(f.name)} ↗</a>`;
}
const keys = ["course", "week", "category"];
function filtered() {
  return all("f")
    .filter((f) => keys.every((k, i) => !filters[i] || f[k] == filters[i]))
    .sort((a, b) => a.week - b.week);
}
function library() {
  let rows = filtered().filter((x) => !hits || hits.some((h) => h[0] == x.id));
  if (hits)
    rows.sort(
      (a, b) =>
        hits.findIndex((h) => h[0] === a.id) -
        hits.findIndex((h) => h[0] === b.id),
    );
  return `<div class="panel"><form class="bar" onsubmit="lookup(event)"><input class="grow" id="q" placeholder="哪些课件讲过梯度下降？" value="${esc(query)}"><button class="primary">搜索内容</button></form>
 <div class="bar">${keys.map((k, i) => `<select onchange="filters[${i}]=this.value;hits=null;show(2)"><option value="">全部${["课程", "周次", "类型"][i]}</option>${[...new Set(all("f").map((x) => x[k]))].map((v) => `<option value="${esc(v)}" ${filters[i] == v ? "selected" : ""}>${i == 1 ? (v ? "第 " + v + " 周" : "周次未标注") : esc(v)}</option>`).join("")}</select>`).join("")}<button onclick="chosen=[...new Set(chosen.concat(visible))];show(2)">全选结果</button></div></div>
 ${
   filtered().some((x) => x.error)
     ? "<details><summary>部分文件未能解析</summary>" +
       filtered()
         .filter((x) => x.error)
         .map((x) => esc(x.name + " " + x.error))
         .join("<br>") +
       "</details>"
     : ""
 }
 <div class="grid"><div>${((window.visible = rows.map((x) => x.id)), rows).map((x) => `<article><label><input type="checkbox" ${chosen.includes(x.id) ? "checked" : ""} onchange="toggle('${x.id}')"> ${esc(x.course)} · ${x.week ? "第 " + x.week + " 周" : "周次未标注"} · ${esc(x.category)}</label><small style="display:block">${esc(x.module)}</small><h3>${fileLink(x)}</h3>${esc(x.error)} ${x.url ? src(x) : ""}${snippets(x, hits)}</article>`).join("") || "没有匹配资料"}</div>
 <div class="panel" style="margin-top:12px"><h3>已选资料 · ${chosen.length}</h3>${chosen.map((i, j) => `<div class="line row">${j + 1}. W${items[i].week} ${esc(items[i].name)}<span>${j ? '<button onclick="move(' + j + ')">↑</button>' : ""} <button onclick="toggle('${i}')">×</button></span></div>`).join("")}<div class="bar"><button onclick="editLabels()">设置周次和类型</button><button onclick="chosen.sort((a,b)=>items[a].week-items[b].week);show(2)">按周次排序</button><button onclick="chosen=[];show(2)">清空</button></div>压缩包内目录 <input id="folder" value="复习资料"><div class="bar">${["download", "merge", "summary"].map((op) => `<button onclick="prepare('${op}',chosen,{folder:$('folder').value,topic:query})">${ops[op]}</button>`).join("")}</div></div></div>`;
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
function toggle(i) {
  chosen = chosen.includes(i) ? chosen.filter((x) => x != i) : [...chosen, i];
  show(2);
}
function move(j) {
  chosen.splice(j - 1, 0, chosen.splice(j, 1)[0]);
  show(2);
}
async function lookup(e) {
  e.preventDefault();
  query = $("q").value;
  hits = null;
  if (query) {
    const ids = filtered().map((x) => x.id);
    if (!ids.length) {
      hits = [];
      show(2);
      return;
    }
    const btn = e.submitter || $("q").nextElementSibling;
    btn.disabled = true;
    try {
      const pending = ids.filter(
        (i) =>
          items[i].indexed === false &&
          /\.(pdf|pptx|docx|txt|md|csv|png|jpg|jpeg)$/i.test(items[i].name),
      );
      for (const [j, id] of pending.entries()) {
        btn.textContent = "建立索引 " + (j + 1) + "/" + pending.length;
        const result = await api("index", { ids: [id] });
        items[id] = result.items[id];
      }
      btn.textContent = "检索中…";
      hits = await api("search", { q: query, ids });
    } finally {
      btn.disabled = false;
      btn.textContent = "搜索内容";
    }
  }
  if (tab === 2) show(2);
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
  modal(
    `<h2>确认${ops[op]}</h2>${p.objects.map(esc).join("<br>")}<pre>${esc(explain(p.params))}</pre>${p.previous ? "<p>已有待办：" + esc(p.previous.time + " " + p.previous.place + " " + p.previous.action) + "</p>" : ""}${op == "submit" ? (blocked ? "只读预览 · 真实提交已关闭，不会上传文件。" : data.live ? "将上传到真实课程，可能产生新提交记录。" : "仅模拟提交。") : ""}<div class="bar"><button class="primary" ${blocked ? "disabled" : ""} onclick="execute(this)">确认执行</button><button onclick="cancel()">取消</button></div>`,
  );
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
  if (r.zip && window.showDirectoryPicker)
    msg += `<button onclick="saveDirectory('${r.zip}',this)">选择目录并保存文件</button> `;
  show(tab);
  modal(msg + '<button onclick="closeBox()">关闭</button>');
}
function explain(value) {
  const labels = {
    category: "资料类型",
    week: "周次",
    time: "时间",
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
      ([k, v]) => !["rev", "zip", "source", "url"].includes(k) && v !== "",
    )
    .map(
      ([k, v]) =>
        (labels[k] || k) +
        "：" +
        (Array.isArray(v)
          ? "\n" +
            v.map((x) => (Array.isArray(x) ? x.join(" · ") : x)).join("\n")
          : v),
    )
    .join("\n");
}
let activeChat = null,
  retryChat = null,
  chatDraft = "",
  expansion = null;
function chat() {
  const busy = activeChat ? "disabled" : "";
  return `<div class="panel"><div class="row"><h2>今天想处理什么？</h2><button onclick="clearConversation()" ${busy}>清空对话</button></div>
 <div class="bar">${["未来三天未提交的作业", "未交作业及提交要求", "查看最新公告", "哪些课件讲过梯度下降"].map((t) => `<button ${busy} onclick="ask(this.textContent)">${t}</button>`).join("")}</div>
 <div id="history" role="log">${historyRows.join("")}
 ${inlineId ? card(inlineId) : ""}
 ${activeChat ? `<div class="answer" id="stream">${esc(activeChat.partial)}</div><div class="bubble row" role="status"><span><i class="spinner"></i><span id="phase">${esc(activeChat.phase)}</span> · <span id="elapsed">0</span> 秒</span><button onclick="activeChat.controller.abort()">停止等待</button></div>` : ""}
 ${!busy && retryChat ? '<button onclick="retryChat()">重试</button>' : ""}
 ${!busy && expansion ? `<button onclick="expandSearch()">检索其余 ${expansion.remaining.length} 份资料</button>` : ""}
 </div><form class="bar" onsubmit="event.preventDefault();ask($('input').value)"><input class="grow" id="input" value="${esc(chatDraft)}" oninput="chatDraft=this.value" required placeholder="输入问题，或继续处理上一次结果"><button class="primary" ${busy}>${busy ? "处理中…" : "发送 ↑"}</button></form></div>`;
}
function redrawChat() {
  if (tab !== 3) return;
  show(3);
  if (!activeChat) $("input").focus({ preventScroll: true });
}
function progress(phase) {
  activeChat.phase = phase;
  if ($("phase")) $("phase").textContent = phase;
}
async function runChat(task, retry) {
  if (activeChat) return;
  retryChat = null;
  const controller = new AbortController(),
    start = Date.now();
  activeChat = { controller, phase: "正在思考…" };
  redrawChat();
  const tick = setInterval(() => {
    if ($("elapsed"))
      $("elapsed").textContent = Math.floor((Date.now() - start) / 1000);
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
    historyRows.push('<div class="bubble" role="alert">' + esc(msg) + "</div>");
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
  historyRows.push(
    '<div class="bubble">' +
      esc(r.message || (!context.length ? "未找到相关结果" : "")) +
      context
        .map((id, i) => {
          const x = items[id];
          return `<div class="line">${i + 1}. ${esc(x.course + " · " + (x.kind === "f" && x.week ? "第" + x.week + "周 · " : "") + x.name)} ${x.kind === "a" ? fmt(x.due) + (x.submitted ? " 已提交" : " 未提交") : esc(x.body)} ${x.kind === "f" ? fileLink(x) : src(x)}${snippets(x, r.hits)}</div>`;
        })
        .join("") +
      "</div>",
  );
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
async function ask(q) {
  q = q.trim();
  if (activeChat || !q) return;
  chatDraft = "";
  expansion = null;
  inlineId = null;
  const input = {
    q: next && /^第/.test(q) ? next + q : q,
    context,
    staged: true,
  };
  historyRows.push('<div class="bubble mine">' + esc(q) + "</div>");
  const task = async (request) => {
    const r = await request("chat", input);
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
          data.model !== "本地规则" &&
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
      if (data.model !== "本地规则" && r.scope.length) {
        await rank(r, request);
        await followSearch(r);
        return;
      }
    }
    if (r.op === "ask" && !r.next) {
      historyRows.push('<div class="bubble">' + esc(r.message) + "</div>");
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
    if (r.op === "delete") await prepare("delete", [id], {});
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
$("today").textContent = new Date().toLocaleDateString("zh-CN", {
  weekday: "long",
  month: "long",
  day: "numeric",
});
sync(false, true);
