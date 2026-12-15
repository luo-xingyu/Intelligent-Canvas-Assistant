const icon = (k) => (k === "video" ? "▷" : k === "folder" ? "▸" : ""),
  read = (k, def = []) =>
    JSON.parse(localStorage.getItem(historyKey + "." + k) || "null") ?? def,
  write = (k, v) => {
    localStorage.setItem(historyKey + "." + k, JSON.stringify(v));
    workspace.saved(k, v);
  };
let course = "",
  courseTab = "a",
  dateFocus = new Date(),
  calendarMode = "月",
  events = [],
  calCourse = "",
  remoteReady = false;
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
function shift(d, n) {
  let t = new Date(d);
  t.setDate(t.getDate() + n);
  return t;
}
function titleRow(h, t, fn) {
  return `<div class="row sectionTitle"><h2>${h}</h2>${t ? `<button class="link" onclick="${fn}">${t} ${icon("chevron-right")}</button>` : ""}</div>`;
}
function itemRow(x) {
  const file = x.kind === "f",
    work = x.kind === "a";
  return `<button class="entry" onclick="jump('${x.id}')"><i class="square c${courses().indexOf(x.course) % 4}">${icon(file ? "file-text" : work ? "clipboard-list" : x.kind === "n" ? "bell" : "graduation-cap")}</i><span><strong>${esc(x.name)}</strong><small>${esc(x.course)}${work ? "　" + (x.due ? fmt(x.due) + " 截止" : "没有截止时间") : x.posted ? "　" + fmt(x.posted) : ""}</small></span>${work ? (x.submitted ? "已提交" : "待提交") : ""}${icon("chevron-right")}</button>`;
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
  else
    modal(
      `<small>${esc(x.course)}</small><h2>${esc(x.name)}</h2><pre>${esc(x.body)}</pre><div class="bar">${x.kind === "n" ? `<button onclick="todo('${i}')">设置待办</button>` : ""}<button onclick="dock(['${i}'])">问 AI</button>${x.url ? src(x) : ""}<button onclick="closeBox()">关闭</button></div>`,
    );
}
function enterCourse(i) {
  course = courses()[i];
  courseTab = "a";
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
function addEvent() {
  modal(
    `<h2>添加本机日程</h2><form onsubmit="event.preventDefault();savePref('events',[...read('events'),{local:Date.now(),name:this.subject.value,due:this.due.value,course:calCourse}]);closeBox();show(8)"><input required name="subject" placeholder="考试或复习安排"><input required type="datetime-local" name="due" value="${day(dateFocus)}T09:00"><button class="primary">添加</button></form>`,
  );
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
function grades() {
  return (
    courses()
      .map((c, index) => {
        let rows = all("g").filter((x) => x.course === c);
        if (!rows.length) return "";
        return `<section class="panel"><div class="row"><h2>${esc(c)}</h2><button onclick="gradeCalc(${index})">评分规则与试算</button></div>${rows.map((x) => `<div class="line"><div class="row"><strong>${esc(x.name)}</strong><em>${esc(x.body.split("\n")[0])} ${x.possible != null ? "/ " + x.possible : ""}${x.late ? " · 迟交" : ""}</em></div><p>${esc(x.feedback || x.body.split("\n").slice(1).join(" "))}</p><button onclick="dock(['${x.id}'],'根据老师反馈给出下一步修改建议')">分析反馈</button> ${src(x)}</div>`).join("")}</section>`;
      })
      .join("") || "暂无已公布的成绩"
  );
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

const savePref = write;
async function gradeCalc(i) {
  const c = courses()[i],
    cid = Object.keys(data.courses || {}).find((k) => data.courses[k] === c);
  modal("<h2>读取课程评分规则…</h2>");
  let res =
    data.live && cid
      ? await api("gradeGroups", { cid })
      : { weighted: false, groups: [] };
  modal(`<h2>${esc(c)}</h2>${res.weighted ? res.groups.map((g) => `<div class="line row"><span>${esc(g.name)}</span><strong>${esc(g.weight)}%</strong></div>`).join("") : "<p>没有可用的官方分组权重。</p>"}
 <h3>目标成绩试算</h3><small>按你填写的百分制假设计算，未计入免修、额外加分或丢弃最低分等规则，不代表官方成绩。</small>
 <form oninput="projectGrade(this)"><label>已完成部分平均分<input type="number" required min="0" max="100" step="any" name="score"></label><label>已完成部分占总评（%）<input required min="0" max="99.99" type="number" step="any" name="weight"></label><label>目标总评<input type="number" required min="0" max="100" step="any" name="goal"></label><strong id="projected"></strong></form><button onclick="closeBox()">关闭</button>`);
}
function projectGrade(f) {
  const need =
    (f.goal.value * 100 - f.score.value * f.weight.value) /
    (100 - f.weight.value);
  $("projected").textContent = f.checkValidity()
    ? need > 100
      ? "按当前假设，剩余部分满分也不足以达到目标。"
      : "剩余部分平均至少 " + Math.max(0, Math.ceil(need * 100) / 100) + " 分。"
    : "";
}
let referenceIds = [],
  selectedExcerpt = "",
  mentorAbort;
function typeset(el) {
  if (window.renderMathInElement)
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
  referenceIds = ids.filter((i) => items[i]).slice(0, 12);
  selectedExcerpt = selection.slice(0, 4500);
  {
    closeBox();
    return workspace.mentor(referenceIds, q, selectedExcerpt, provider);
  }
}
function sessions() {
  modal(
    `<h2>会话与问答</h2><button onclick="newSession()">＋ 新建对话</button>${read(
      "sessions",
    )
      .map(
        (r, i) =>
          `<div class="line row"><button onclick="newSession(${i})">${esc(r.title)}</button><button onclick="renameSession(${i})">重命名</button><button onclick="removeSession(${i})">删除</button></div>`,
      )
      .join("")}<h3>随课问答</h3>${read("answers")
      .map(
        (r, i) =>
          `<details><summary>${esc(r.q)}</summary><pre>${esc(r.answer)}</pre><button onclick="restoreRefs(${i})">重新提问</button></details>`,
      )
      .join(
        "",
      )}<div class="bar"><button onclick="if(confirm('删除随课问答记录？')){savePref('answers',[]);sessions()}">清空问答</button><button onclick="closeBox()">关闭</button></div>`,
  );
}
function restoreRefs(i) {
  let r = read("answers")[i];
  dock(r.ids, r.q);
}
function newSession(i) {
  if (activeChat) return;
  const list = read("sessions"),
    picked = i == null ? null : list.splice(i, 1)[0],
    old = localStorage.getItem(historyKey);
  if (old && savedRows.length)
    list.unshift({ title: savedRows[0].text.slice(0, 28), raw: old });
  write("sessions", list.slice(0, 25));
  if (picked) localStorage.setItem(historyKey, picked.raw);
  else localStorage.removeItem(historyKey);
  loadConversation();
  closeBox();
  show(3);
}
function renameSession(i) {
  let list = read("sessions"),
    v = prompt("会话名称", list[i].title);
  if (v) {
    list[i].title = v;
    write("sessions", list);
    if ($("box").open) sessions();
  }
}
function removeSession(i) {
  let list = read("sessions");
  list.splice(i, 1);
  write("sessions", list);
  if ($("box").open) sessions();
}
function review(c) {
  if (!c) {
    modal(
      `<h2>选择复习课程</h2>${courses()
        .map(
          (v, i) =>
            `<button class="entry" onclick="review(courses()[${i}])">${esc(v)}</button>`,
        )
        .join("")}`,
    );
    return;
  }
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
async function saveDirectory(token, button) {
  let root;
  try {
    root = await window.showDirectoryPicker({ mode: "readwrite" });
  } catch (e) {
    if (e.name !== "AbortError")
      $("err").textContent = "目录授权失败，可以改用 ZIP。";
    return;
  }
  button.disabled = true;
  const failed = [];
  let count = 0;
  try {
    const names = await api("manifest", { token });
    for (const [i, name] of names.entries()) {
      button.textContent = "正在保存 " + (i + 1) + "/" + names.length;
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
    button.textContent = "已保存 " + count + " 项至 " + root.name;
    if (failed.length) $("err").textContent = failed.join("；");
  } finally {
    button.disabled = false;
  }
}
function editLabels() {
  if (!chosen.length) return tell("请先选择资料");
  const f = items[chosen[0]];
  modal(`<h2>设置本地分类</h2><p>应用于选中的 ${chosen.length} 份资料，不修改 Canvas。</p>
 类型 <select id="labelType">${["课件", "讲义", "作业附件", "实验资料", "阅读材料", "试题", "视频", "其他"].map((t) => `<option ${f.category === t ? "selected" : ""}>${t}</option>`).join("")}</select>
 <div class="bar"><button onclick="prepare('label',chosen,{category:$('labelType').value})">预览修改</button><button onclick="closeBox()">取消</button></div>`);
}
async function syncSettings(target) {
  const board = await api("dashboard"),
    d = board.desktop;
  if (target && !target.isConnected) return;
  renderForm(
    target,
    `<h2>同步与提醒</h2><label>作业临期提前 <input type="number" min="1" max="8760" id="threshold" style="width:90px" value="${threshold}"> 小时</label><br>
 <label>自动同步 <select id="cadence">${[0, 5, 15, 30, 60].map((n) => `<option value="${n}" ${(d.enabled ? d.minutes : preferences.minutes) === n ? "selected" : ""}>${n ? "每 " + n + " 分钟" : "关闭"}</option>`).join("")}</select></label>
 ${desktopMode ? '<input hidden type="checkbox" id="desktop"><p>默认仅在应用内提醒。需要关窗后继续接收系统通知，请开启后台常驻。</p>' : `<p><label><input type="checkbox" id="desktop" ${preferences.notify && !d.enabled ? "checked" : ""} onchange="if(this.checked){$('resident').checked=false;$('login').checked=false}"> 浏览器通知</label><small>保持网页打开，接收公告、评分与临期提醒。</small></p>`}
 <p><label><input type="checkbox" id="resident" ${d.enabled ? "checked" : ""} onchange="if(this.checked)$('desktop').checked=false;else $('login').checked=false"> 后台常驻通知</label><small>关闭窗口后继续同步。请保持本机服务运行，WSL 模式还需保持发行版运行。</small></p>
 <label><input type="checkbox" id="login" ${d.login ? "checked" : ""} onchange="if(this.checked){$('resident').checked=true;$('desktop').checked=false}"> 登录系统时自动启动</label>
 <p>待办按指定时间提醒，不受同步间隔影响。</p>
 ${board.snooze && Date.parse(board.snooze) > Date.now() ? "暂停提醒至 " + fmt(board.snooze) : ""}
 <p class="bad">${esc(board.error)}</p>
 <div class="bar"><button class="primary" onclick="saveSettings()">保存</button> <button onclick="closeBox()">取消</button>
 ${d.enabled ? `<button onclick="api('snooze').then(syncSettings)">稍后提醒 · 1 小时</button>` : ""}</div>
 <hr><div class="bar"><button onclick="verifyFiles()">核验缓存文件</button><button onclick="if(confirm('停止本机服务和定时任务？'))api('exit').then(()=>modal('服务已停止，请重新启动。'))">退出服务</button></div>`,
  );
}
async function saveSettings() {
  const enabled = $("desktop").checked;
  const hours = Math.min(8760, Math.max(1, +$("threshold").value));
  if (
    enabled &&
    (!("Notification" in window) ||
      (await Notification.requestPermission()) !== "granted")
  ) {
    ($("formError") || $("err")).textContent =
      "浏览器未允许通知。请在站点权限中开启，或取消勾选。";
    return;
  }
  const resident = $("resident").checked;
  if (resident && !+$("cadence").value) throw Error("请选择后台同步间隔");
  if (resident || data.desktop?.enabled)
    data.desktop = await api("settings", {
      enabled: resident,
      login: $("login").checked,
      minutes: +$("cadence").value || 15,
      hours: hours,
    });
  localStorage.hours = threshold = hours;
  preferences = { minutes: Number($("cadence").value), notify: enabled };
  localStorage.setItem(
    historyKey + ".preferences",
    JSON.stringify(preferences),
  );
  scheduleSync();
  closeBox();
  tell("提醒设置已保存");
  notifyUpdates(data);
}
function scheduleSync() {
  clearInterval(syncTimer);
  if (data.desktop?.enabled) {
    syncTimer = setInterval(async () => {
      if (
        !activeChat &&
        !$("box").open &&
        !syncing &&
        [0, 1, 6, 7, 8, 9].includes(tab) &&
        !document.querySelector("input:focus,textarea:focus")
      ) {
        data = await api("state");
        items = data.items;
        $("stamp").textContent = "上次同步 " + fmt(data.synced);
        show(tab);
      }
    }, 30000);
    return;
  }
  if (preferences.minutes && data.live)
    syncTimer = setInterval(async () => {
      if (activeChat || $("box").open || syncing) return;
      try {
        await sync(false, false, true);
      } catch {
        $("stamp").textContent = "自动同步失败 · 请重试";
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

async function updateThreshold(value) {
  const hours = Math.min(8760, Math.max(1, Number(value)));
  if (data.desktop?.enabled)
    data.desktop = await api("settings", { ...data.desktop, hours });
  localStorage.hours = threshold = hours;
  show(0);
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

async function saveToSyncFolder(id, button) {
  const f = items[id];
  if (
    !confirm(
      "请选择交大云盘客户端已同步的本地文件夹。保存后由客户端上传，请确认这份课程资料允许同步。",
    )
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
  button.disabled = true;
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
    button.textContent =
      "已保存到 " + directory.name + "，请在云盘客户端查看同步状态";
  } finally {
    button.disabled = false;
  }
}
async function connections(section = "canvas", target) {
  const previous = $("connectionForm");
  if (
    $("box").open &&
    previous?.dataset.changed &&
    !confirm("切换设置会放弃尚未保存的修改，继续吗？")
  )
    return;
  const c = await api("connections");
  const canvas = section === "canvas";
  const stored = canvas ? c.hasToken : c.hasKey;
  const models = ["deepseek-chat", "deepseek-reasoner", "qwen3.8-27b", "qwen"];
  const custom = !models.includes(c.MODEL);
  const secret = canvas ? "CANVAS_TOKEN" : "API_KEY";
  if (target && !target.isConnected) return;
  renderForm(
    target,
    `<div class="connections">
    <div class="row"><h2>连接设置</h2><button onclick="privacy()">数据与隐私</button><button onclick="closeBox()" aria-label="关闭">×</button></div>
    <div class="switcher">
      <button aria-pressed="${canvas}" onclick="connections()">Canvas 账号</button>
      <button aria-pressed="${!canvas}" onclick="connections('ai')">AI 模型</button>
    </div>
    <form id="connectionForm" autocomplete="off">
    ${
      canvas
        ? `
    <label>课程来源<select name="MODE">
      <option value="demo">演示课程</option>
      <option value="live" ${c.MODE === "live" ? "selected" : ""}>我的 Canvas 课程</option>
    </select></label>
    <label>Canvas 站点<input required type="url" name="CANVAS_URL" value="${esc(c.CANVAS_URL)}"></label>
    `
        : `
    <label>模型服务地址 · Base URL<input required type="url" name="API_BASE_URL" value="${esc(c.API_BASE_URL)}"></label>
    <label>模型<select id="modelPicker" onchange="this.form.MODEL.hidden=!!this.value;this.form.MODEL.value=this.value">
    ${models.map((m, i) => `<option value="${m}" ${m === c.MODEL ? "selected" : ""}>${["DeepSeek V4 Flash", "DeepSeek 推理", "Qwen3.8-27B", "Qwen3.8-27B"][i]} · ${m}</option>`).join("")}
    <option value="" ${custom ? "selected" : ""}>自定义调用名</option></select>
    <input required name="MODEL" placeholder="输入模型调用名" value="${esc(c.MODEL)}" ${custom ? "" : "hidden"}></label>`
    }
    <label>${canvas ? "Canvas Token" : "API Key"} <small>${stored ? "已保存" : "未配置"}</small>
    <input name="${secret}" type="password" autocomplete="new-password" placeholder="${stored ? "留空保留，输入新值替换" : "粘贴到这里"}"></label>
    ${stored ? `<label class="erase"><input type="checkbox" name="clear" onchange="this.form.elements['${secret}'].disabled=this.checked"> 删除已保存的${canvas ? "令牌（请先选择演示课程）" : "密钥，改用本地规则"}</label>` : ""}
    ${
      canvas
        ? `<details><summary>在哪里获取 Canvas Token？</summary><p>打开 <a href="https://oc.sjtu.edu.cn/profile/settings" target="_blank" rel="noopener">交大 Canvas 个人设置 ↗</a>，在“已批准的集成”中新建访问令牌，复制后粘贴到上方。</p></details>`
        : "<small>测试只发送一条简短消息，不含课程资料。未配置密钥时使用本地规则。</small>"
    }
    <div id="connectionStatus" role="status"></div>
    <div class="row"><button type="button" id="probe">测试连接</button><button class="primary">${canvas ? "保存并同步" : "保存模型"}</button></div>
    </form></div>`,
  );
  const form = $("connectionForm");
  form.oninput = (e) => {
    form.dataset.changed = "yes";
    $("connectionStatus").textContent = (
      $("formError") || $("err")
    ).textContent = "";
    if (canvas && e.target === form.CANVAS_TOKEN && form.CANVAS_TOKEN.value)
      form.MODE.value = "live";
  };
  async function send(test) {
    if (!form.reportValidity()) return;
    const body = Object.fromEntries(new FormData(form));
    const status = $("connectionStatus");
    ($("formError") || $("err")).textContent = "";
    status.textContent = test ? "正在测试连接…" : "正在保存…";
    const controls = [...form.elements].filter((x) => !x.disabled);
    controls.forEach((x) => (x.disabled = true));
    try {
      const result = await api("connections", { ...body, section, test });
      if (test) status.textContent = result.message;
      else if (canvas) location.reload();
      else {
        data.model =
          body.clear || (!stored && !body.API_KEY) ? "本地规则" : body.MODEL;

        show(tab);
        closeBox();
        tell("已保存 · " + data.model);
      }
    } catch (e) {
      status.textContent = e.message;
    } finally {
      controls.forEach((x) => (x.disabled = false));
    }
  }
  $("probe").onclick = () => send(true);
  form.onsubmit = (e) => {
    e.preventDefault();
    send(false);
  };
  if (!target)
    $("box").addEventListener("close", () => form.reset(), { once: true });
}
function codexDock() {
  closeBox();
  write("engine", "codex");
  show(3);
}
async function agentSetup(target) {
  const config = await api("agentConfig"),
    v = config.mcpServers.zhike;
  if (target && !target.isConnected) return;
  renderForm(
    target,
    `<div class="codexPanel"><div class="row"><h2>Codex CLI</h2><button onclick="closeBox()">关闭</button></div>
 <p>对话助手顶部可切换到 Codex CLI。使用知课对话无需注册 MCP。</p>
 <section><strong>在知课里使用 Codex</strong><p id="cliStatus" role="status">正在检查安装和登录状态…</p>
 <div class="bar"><button class="primary" id="askCodex" onclick="codexDock()" disabled>用 Codex 提问</button><button id="cliProbe" onclick="cliAction('probe')" disabled>测试回答</button><button onclick="cliAction('status')">重新检测</button></div>
 <details><summary>如何安装和登录？</summary><p>在运行知课后端的系统中安装 Codex CLI。WSL 用户请在 WSL 终端执行。安装后重启知课。</p><pre>npm install -g @openai/codex\ncodex login</pre><p>使用 Codex 账号额度，与学校 API Key 分开。</p></details></section>
 <section><strong>高级 · 让终端中的 Codex 查询知课</strong><p id="mcpStatus">检测 MCP 注册状态…</p>
 <div class="bar"><button id="cliRegister" disabled>连接 MCP</button><button onclick="cliAction('test')">测试工具连接</button></div>
 <small>连接后请在新开的 Codex 会话中试问：“通过 zhike 查询未来三天未交的作业。”保持知课运行。提交作业仍需在知课确认。</small></section>
 <div id="cliMessage" role="status"></div>
 <details><summary>手动配置与其他 MCP 客户端</summary><button onclick="navigator.clipboard.writeText($('mcp').textContent)">复制配置</button><pre>codex mcp add zhike -- "${esc(v.command)}" ${v.args.map((x) => '"' + esc(x) + '"').join(" ")}</pre><pre id="mcp">${esc(JSON.stringify(config, null, 2))}</pre><button onclick="navigator.clipboard.writeText($('mcp').textContent).then(()=>this.textContent='已复制')">复制 MCP 配置</button></details></div>`,
  );
  await cliAction("status");
}
async function cliAction(op) {
  const msg = $("cliMessage");
  if (!msg) return;
  const edit = ["add", "remove"].includes(op);
  if (
    edit &&
    !confirm(
      op === "add"
        ? "在当前用户的 Codex 配置中注册 zhike？之后 Codex 可读取课程、资料并发起技能。"
        : "仅移除当前知课注册的 zhike MCP，不会退出 Codex 登录。",
    )
  )
    return;
  if (
    op === "probe" &&
    !confirm("向 Codex 发送一条测试消息，会使用账号额度，不含课程内容。")
  )
    return;
  const busy = [
    ...document.querySelectorAll(".codexPanel section button"),
  ].filter((b) => !b.disabled);
  busy.forEach((b) => (b.disabled = true));
  msg.textContent =
    op === "probe"
      ? "正在等待 Codex 回答…"
      : op === "test"
        ? "正在启动本地 MCP 服务并读取技能…"
        : "正在检查 Codex CLI…";
  try {
    const result = await api("codex", {
      op,
      confirm: edit,
      key: crypto.randomUUID(),
    });
    if (msg !== $("cliMessage")) return;
    if (op === "test") {
      msg.textContent =
        "工具连接正常，已发现 " +
        result.tools.length +
        " 项工具，成功读取技能列表。";
      return;
    }
    if (op === "probe") {
      msg.textContent = "Codex 已回答：" + result.message.slice(0, 80);
      return;
    }
    $("cliStatus").textContent = result.installed
      ? result.version +
        " · " +
        (result.loggedIn ? "已登录" : "未登录，请在终端执行 codex login")
      : "未找到 Codex CLI。请先安装，或检查启动知课的系统路径。";
    $("mcpStatus").textContent =
      {
        connected: "已注册 · zhike",
        missing: "尚未注册",
        conflict: "发现其他位置或已停用的同名配置，请先在终端核对。",
      }[result.registration] || "未安装 CLI，仍可测试本地工具。";
    const connected = result.registration === "connected";
    const button = $("cliRegister");
    button.textContent = connected ? "断开 MCP" : "连接 MCP";
    button.onclick = () => cliAction(connected ? "remove" : "add");
    busy.forEach((b) => (b.disabled = false));
    busy.length = 0;
    button.disabled = !result.installed || result.registration === "conflict";
    $("askCodex").disabled = $("cliProbe").disabled = !result.loggedIn;
    msg.textContent = edit
      ? connected
        ? "已连接。请新开 Codex 会话使用。"
        : "已移除注册。"
      : "";
  } catch (e) {
    msg.textContent = e.message;
    if (op === "status") {
      $("cliStatus").textContent = "检测失败";
      $("mcpStatus").textContent = "请重试或使用手动配置。";
    }
  } finally {
    busy.forEach((b) => (b.disabled = false));
  }
}
