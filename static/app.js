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
  if (window.workspace) return workspace.api(action, obj, signal);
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
  window.workspace?.controls($("box"));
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
  $("syncButton").disabled = true;
  $("syncButton").textContent = "同步中…";
  const previous = data;
  if (!auto) tell("正在读取课程…");
  try {
    data = await api(init ? "state" : "sync", { update });
  } finally {
    syncing = false;
    $("syncButton").disabled = false;
    $("syncButton").textContent = "同步";
  }

  items = data.items;
  if (init) {
    loadConversation();
    initStudent();
  }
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
      [0, 1, 6, 7, 8, 9].includes(tab) &&
      !document.querySelector("input:focus,textarea:focus"))
  )
    show(tab);
  if (!window.workspace && init && !location.hash) {
    if (localStorage.introStep) resumeIntro();
    else if (!data.live && !localStorage.onboardingComplete) welcome(0);
  }
  if (!window.workspace && init && location.hash === "#updates") show(1);
  if (!window.workspace && init && /^#review[=/]/.test(location.hash)) {
    pending = await api("preview", { token: location.hash.slice(8) });
    displayPreview();
  }
}
function show(i) {
  tab = i;
  $("title").textContent = tabs[i];
  if (window.workspace) {
    workspace.page(i, data, courses(), course, selected);
    if ([6, 11].includes(i) || (i === 7 && !course)) {
      $("view").replaceChildren();
      return;
    }
  } else navigation(i);
  $("view").innerHTML = [
    assignments,
    news,
    library,
    chat,
    recordingPage,
    cloudPage,
    overview,
    courseSpace,
    calendarView,
    grades,
    transfers,
    settingsPage,
  ][i]();
  window.workspace?.controls($("view"));
  if (i === 0 && $("assignmentText")) {
    const text = $("assignmentText");
    const toggle = $("fullText");
    toggle.hidden = text.scrollHeight <= text.clientHeight + 1;
    toggle.onclick = () => {
      const open = text.classList.toggle("expanded");
      toggle.textContent = open ? "收起说明" : "展开全文 ↓";
      if (!open) text.scrollIntoView({ block: "center" });
    };
  }
  if (i === 10) refreshTransfers();
  if (i === 3) {
    if(window.workspace) document.querySelectorAll("#history .markdown-answer").forEach(el=>workspace.markdown(el,el.textContent));
    const history = $("history"),
      card = history.querySelector(".review-card");
    history.scrollTop =
      card && !activeChat
        ? card.getBoundingClientRect().top - history.getBoundingClientRect().top
        : history.scrollHeight;
  }
}
function select(id) {
  if (!workList().some((x) => x.id === id)) {
    workFilter = "all";
    workCourse = workQuery = "";
  }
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
let workFilter = "open",
  workCourse = "",
  workQuery = "";
function workList() {
  const rows = all("a").filter(
    (a) =>
      (!workCourse || a.course === workCourse) &&
      (workFilter === "all" || (workFilter === "done") === !!a.submitted) &&
      (a.course + a.name).toLowerCase().includes(workQuery.toLowerCase()),
  );
  return rows.sort(
    (a, b) =>
      workOrder(a) - workOrder(b) ||
      Date.parse(a.due || "2099") - Date.parse(b.due || "2099"),
  );
}
function workOrder(a) {
  return a.submitted ? 3 : !a.due ? 1 : Date.parse(a.due) < Date.now() ? 2 : 0;
}
function statusTag(a) {
  const h = (Date.parse(a.due) - Date.now()) / 36e5;
  return `<em class="${a.submitted ? "" : h < threshold ? "hot" : "neutral"}">${a.submitted ? "已提交" : !a.due ? "待提交" : h < 0 ? "已逾期" : h < 1 ? "不足 1 小时" : h < threshold ? "剩 " + Math.ceil(h) + " 小时" : "待提交"}</em>`;
}
function chooseWork() {
  selected = null;
  show(0);
}
function assignments() {
  const rows = workList();
  let a = rows.find((x) => x.id === selected) || rows[0];
  selected = a?.id;
  const courses = [...new Set(all("a").map((x) => x.course))];
  return `<div class="workbench"><section class="queue">
 <div class="bar tabs">${[
   ["open", "未提交"],
   ["done", "已提交"],
   ["all", "全部"],
 ]
   .map(
     ([k, t]) =>
       `<button aria-pressed="${k === workFilter}" onclick="workFilter='${k}';chooseWork()">${t} ${all("a").filter((x) => k === "all" || (k === "done") === !!x.submitted).length}</button>`,
   )
   .join("")}</div>
 <select aria-label="筛选课程" onchange="workCourse=this.value;chooseWork()"><option value="">全部课程</option>${courses.map((c) => `<option ${c === workCourse ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
 <input type="search" id="workQuery" placeholder="搜索作业或课程 · 回车筛选" value="${esc(workQuery)}" onchange="workQuery=this.value;chooseWork()">
 <div class="workRows">${rows.map((x) => `<button class="workItem ${x === a ? "current" : ""}" onclick="select('${x.id}')"><small>${esc(x.course)}</small><strong>${esc(x.name)}</strong><div class="row"><span>${x.due ? fmt(x.due) + " 截止" : "无截止日期"}</span>${statusTag(x)}</div></button>`).join("") || "<p>没有符合条件的作业。</p>"}</div>
 </section>${a ? workDetail(a) : "<div class=\"panel\">当前筛选下没有作业。<button onclick=\"workFilter='all';workQuery=workCourse='';chooseWork()\">查看全部作业</button></div>"}</div>`;
}
function workDetail(a) {
  const rules = a.rules || [];
  return `<section id="detail" class="panel"><div class="row"><small>${esc(a.course)}</small>${src(a)}</div><h2>${esc(a.name)}</h2>
 <div class="bar workMeta">${statusTag(a)} <strong>${a.due ? fmt(a.due) + " 截止" : "无截止日期"}</strong> ${a.submitted ? "提交于 " + fmt(a.submitted) : ""} ${a.extensions?.length ? " · " + esc(a.extensions.join(" / ").toUpperCase()) : ""}</div>
 ${a.deadline && Date.parse(a.deadline) != Date.parse(a.due) ? '<p class="bad">日期冲突：说明 ' + esc(a.deadline) + " / 平台 " + esc(a.due) + "</p>" : ""}
 <div class="reading"><h3>作业说明</h3><div class="rich" id="assignmentText">${(window.workspace && a.rich ? workspace.clean(a.rich) : a.rich) || esc(a.body || "老师暂未填写说明。").replace(/；|\n/g, "<br>")}</div><button id="fullText" hidden>展开全文 ↓</button></div>
 ${a.attachments.length ? `<div class="attachments">附件　${a.attachments.map((i) => (items[i] ? fileLink(items[i]) : "未收录")).join("　")}</div>` : ""}
 <div class="bar"><button onclick="related('${a.id}')">找相关课件</button><button onclick="dock(['${a.id}',...items['${a.id}'].attachments.filter(i=>items[i])])">结合附件问 AI</button></div><div class="checkArea"><div class="row"><strong>草稿自查</strong>${uploadChoice("inspect")}</div>
 <small>对照老师的要求检查格式与内容，不会提交到 Canvas。${data.model !== "本地规则" ? "草稿文字可能发送给已配置的模型。" : ""}</small>
 ${data.live ? "" : '<small>示例草稿： <a href="/sample/0">命名错误</a> · <a href="/sample/1">缺少章节</a> · <a href="/sample/2">完整版本</a></small>'}
 <details id="ruleBox"><summary>查看自查依据${rules.length ? " · " + rules.length + " 项" : ""}</summary>
 <small>来自作业说明和附件。识别不准确时可在本机调整，不修改老师的要求。</small>
 ${a.pending ? `<button onclick="analyze('${a.id}',this).then(()=>$('ruleBox').open=true)">提取要求</button>` : ""}
 ${rules.map(([k, v, s]) => `<div class="line"><em>${esc(k)}</em> ${esc(v)}<details><summary>来源</summary>${esc(s)}</details></div>`).join("")}
 <button onclick="rules()">调整自查条件</button></details>
 ${a.error || a.missing?.length ? `<p class="bad">${esc(a.error || "部分附件未解析，请核对原件")}</p>` : ""}
 <div id="checks">${draft?.id === a.id ? report() : ""}</div></div></section>`;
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
  return openReader(id, page);
}
const materialFilters = ["course", "week", "category"];
function filtered() {
  return all("f")
    .filter((f) => materialFilters.every((k, i) => !filters[i] || f[k] == filters[i]))
    .sort((a, b) => (a.week || Infinity) - (b.week || Infinity));
}
function fileFilters() {
  const files = all("f");
  return materialFilters
    .map((k, i) => {
      const source =
        i === 1 && filters[0]
          ? files.filter((f) => f.course === filters[0])
          : files;
      const values = [...new Set(source.map((f) => f[k]).filter(Boolean))];
      if (i === 1) values.sort((a, b) => a - b);
      if (!values.length) return "";
      return `<select onchange="filters[${i}]=this.value;${i === 0 ? "filters[1]='';fileFolder='';" : ""}hits=null;show(2)"><option value="">全部${["课程", "周次", "类型"][i]}</option>${values.map((v) => `<option value="${esc(v)}" ${filters[i] == v ? "selected" : ""}>${i === 1 ? "第 " + v + " 周" : esc(v)}</option>`).join("")}</select>`;
    })
    .join("");
}
function library() {
  return fileManager();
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
  if (window.workspace) {
    closeBox();
    return workspace.confirm({title:ops[op],objects:p.objects,details:explain(p.params),
      previous:p.previous,blocked,submit:op==="submit",live:data.live,execute,cancel});
  }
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
let activeChat = null,
  retryChat = null,
  chatDraft = "",
  expansion = null;
function chat() {
  const busy = activeChat ? "disabled" : "";
  return `<div class="panel"><div class="row"><h2>对话助手</h2>${chatEngine()}<button onclick="sessions()">历史会话</button><button onclick="taskCenter()">技能与任务</button><button onclick="connections('ai')">模型设置</button><button onclick="clearConversation()" ${busy}>清空对话</button></div>
 <div class="bar">${["未来三天未提交的作业", "未交作业及提交要求", "查看最新公告", "哪些课件讲过梯度下降"].map((t) => `<button ${busy} onclick="ask(this.textContent)">${t}</button>`).join("")}</div>
 <div id="history" role="log">${historyRows.join("")}
 ${inlineId ? card(inlineId) : ""}
 ${activeChat ? `<div class="answer" id="stream">${esc(activeChat.partial)}</div><div class="bubble row" role="status"><span><i class="spinner"></i><span id="phase">${esc(activeChat.phase)}</span> · <span id="elapsed">0</span> 秒</span><button onclick="activeChat.controller.abort()">停止等待</button></div>` : ""}
 ${!busy && retryChat ? '<button onclick="retryChat()">重试</button>' : ""}
 ${!busy && expansion ? `<button onclick="expandSearch()">检索其余 ${expansion.remaining.length} 份资料</button>` : ""}
 </div><form class="bar" onsubmit="event.preventDefault();ask($('input').value)"><button type="button" onclick="dock(context,chatDraft,'',read('engine','default'))">@ 引用</button><input class="grow" id="input" value="${esc(chatDraft)}" oninput="chatDraft=this.value" required placeholder="输入问题，或继续处理上一次结果"><button class="primary" ${busy}>${busy ? "处理中…" : "发送 ↑"}</button></form></div>`;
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
  if(read("engine","default")==="codex")return codexChat(q);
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
$("today").textContent = new Date().toLocaleDateString("zh-CN", {
  weekday: "long",
  month: "long",
  day: "numeric",
});
if (window.workspace) {
  tab = workspace.initial;
  window.study = {
    route(i, name="") { if(i===7 && course!==name){course=name;courseTab="a"} show(i) },
    async review(token) { pending = await api("preview",{token});displayPreview() },
    calendar(rows) {write("events",read("events").concat(rows));dateFocus=new Date(rows[0].due);calCourse="";show(8)},
    history(row) {write("answers",[row,...read("answers")].slice(0,30))},
  };
}
sync(false, true).then(()=>window.workspace?.ready(data)).catch((e) => {
  window.workspace?.failed();
  $("view").innerHTML =
    `<div class="panel"><h2>无法读取课程</h2><p>${esc(e.message)}</p><button class="primary" onclick="connections()">检查 Canvas 设置</button> <button onclick="location.reload()">重试</button></div>`;
});
