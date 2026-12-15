// Browser-only state is scoped to the Canvas account and this origin.
let historyKey,
  inlineId,
  savedCount = 0,
  savedRows = [],
  preferences,
  syncTimer;
function loadConversation() {
  historyKey = "canvas.chat.v1." + data.profile;
  const saved = JSON.parse(localStorage.getItem(historyKey) || "{}");
  savedRows = saved.rows || [];
  historyRows = savedRows.map(
    (r) =>
      `<div class="bubble archived ${r.mine ? "mine" : ""}">${esc(r.text)}</div>`,
  );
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
    const el = document.createElement("template");
    el.innerHTML = row;
    el.content.querySelectorAll("button,input").forEach((x) => x.remove());
    el.content
      .querySelectorAll("div,p,br,summary")
      .forEach((x) => x.after("\n"));
    savedRows.push({
      mine: !!el.content.querySelector(".mine"),
      text: el.content.textContent.trim().slice(0, 9000),
    });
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
function clearConversation() {
  if (
    activeChat ||
    !confirm("清空这台设备上当前账户的对话和上下文？不会删除待办或课程文件。")
  )
    return;
  historyRows = [];
  savedRows = [];
  savedCount = 0;
  context = [];
  inlineId = null;
  next = "";
  chatDraft = "";
  expansion = null;
  retryChat = null;
  localStorage.removeItem(historyKey);
  redrawChat();
}
function card(id) {
  const a = items[id];
  if (!a) return "";
  return `<div class="review-card"><small>${esc(a.course)} · 截止 ${fmt(a.due)}</small><h3>${esc(a.name)}</h3>
 <div class="row"><strong>草稿自查 · 不会提交到 Canvas</strong><button onclick="select('${id}')">查看完整要求</button></div>
 <small>选择你的作业文件，对照要求检查。${data.model !== "本地规则" ? "草稿文字可能发送给已配置的模型。" : ""}</small>${uploadChoice("checkHere")}
 ${draft?.id === id && checked ? '<div id="checks">' + report() + "</div>" : ""}</div>`;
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
    historyRows.push(
      `<div class="bubble">${esc(file.name)} · 共 ${result.results.length} 项，${failed} 项未通过，${unknown} 项待核对。</div>`,
    );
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
      historyRows.push(`<div class="bubble"><strong>${i + 1}. ${esc(x.name)}</strong>
      ${x.rules?.map(([k, v, source]) => `<div class="requirement"><em>${esc(k)}</em> ${esc(v)}<small>${esc(source)}</small></div>`).join("") || "<p>未提取到明确条件，请核对说明。</p>"}
      ${x.missing?.length ? '<p class="bad">部分附件未解析，请查看原件。</p>' : ""}
      ${x.attachments.map((fid) => (items[fid] ? fileLink(items[fid]) : "")).join(" ")}
      <div class="bar"><button onclick="inlineCheck('${id}')" >自查这份作业的草稿</button>${src(x)}</div></div>`);
    } catch (e) {
      if (e.name === "AbortError") throw e;
      historyRows.push(
        `<div class="bubble">${esc(items[id].name)}：提取失败，${esc(e.message)} <button onclick="select('${id}')">核对原文</button></div>`,
      );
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
function excerpt(id, loc, piece) {
  api("parts", { id }).then((parts) => {
    const index = parts.findIndex(
      (p) => p[0] === loc && (!piece || p[1] === piece),
    );
    if (index < 0) return tell("原文已更新，请重新检索");
    modal(
      `<h3>${esc(items[id].name)}</h3>${parts
        .slice(Math.max(0, index - 1), index + 3)
        .map(
          ([l, t]) =>
            `<div class="line ${l === loc ? "highlight" : ""}"><strong>${esc(l)}</strong><p>${esc(t)}</p></div>`,
        )
        .join(
          "",
        )}<div class="bar">${fileLink(items[id], loc)}<button onclick="closeBox()">关闭</button></div>`,
    );
  });
}
function reference(i, ref) {
  return `<details><summary>〔${i + 1}〕${esc(items[ref.id]?.course)} · ${items[ref.id]?.week ? "第" + items[ref.id].week + "周 · " : ""}${esc(items[ref.id]?.name)} · ${esc(ref.location)}</summary><p>${esc(ref.text)}</p><button onclick="excerpt('${ref.id}',this.dataset.loc,this.dataset.piece)" data-piece="${esc(ref.text)}" data-loc="${esc(ref.location)}">定位原文</button></details>`;
}
async function composeAnswer(question, ids) {
  progress("正在依据课程原文回答…");
  let refs = [], text = "";
  const signal = AbortSignal.any([activeChat.controller.signal, AbortSignal.timeout(120000)]);
  const body = { staged:true, q:question, ids };
  function receive(event) {
    if(event.refs) refs=event.refs;
    if(event.text){
      text+=event.text;
      activeChat.partial=text;
      if($("stream")){
        if(window.workspace) workspace.markdown($("stream"),text);
        else $("stream").textContent=text;
        $("history").scrollTop=$("history").scrollHeight;
      }
    }
  }
  if(window.workspace) await workspace.stream("answer",body,signal,receive);
  else await classicStream("answer",body,signal,receive);
    const cited = [...text.matchAll(/〔(\d+)〕/g)].map((m) => Number(m[1]));
    if (
      refs.length &&
      (!cited.length || cited.some((n) => n < 1 || n > refs.length))
    ) {
      text += "\n引用编号不完整，请展开下方原文复核。";
    }
    historyRows.push(
      `<div class="bubble"><div class="answer markdown-answer">${esc(text)}</div>${refs.map((ref, i) => reference(i, ref)).join("")}</div>`,
    );
}
async function classicStream(action,body,signal,receive){
  const res=await fetch("/api/"+action,{method:"POST",headers:{"X-Canvas":"local","Content-Type":"application/json"},body:JSON.stringify(body),signal});
  if(!res.ok)throw Error("无法读取回答");
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest="",done=false;
  while(true){
    const part=await reader.read();
    const lines=(rest+(part.value||"")).split("\n");
    rest=part.done?"":lines.pop();
    for(const line of lines.filter(Boolean)){
      const frame=JSON.parse(line);
      if(frame.error)throw Error(frame.error);
      receive(frame);
      if(frame.done)done=true;
    }
    if(part.done)break;
  }
  if(!done)throw Error("回答中断，请重试");
}
async function followSearch(r) {
  if (!context.length) return;
  if (r.steps?.includes("answer")) await composeAnswer(r.query, context);
  const op = r.steps?.find((k) => ["merge", "download", "summary"].includes(k));
  if (op && tab === 3)
    await prepare(op, context, { folder: "复习资料", topic: r.query });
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
async function syncSettings() {
  const board = await api("dashboard"),
    d = board.desktop;
  modal(`<h2>同步与提醒</h2><label>作业临期提前 <input type="number" min="1" max="8760" id="threshold" style="width:90px" value="${threshold}"> 小时</label><br>
 <label>自动同步 <select id="cadence">${[0, 5, 15, 30, 60].map((n) => `<option value="${n}" ${(d.enabled ? d.minutes : preferences.minutes) === n ? "selected" : ""}>${n ? "每 " + n + " 分钟" : "关闭"}</option>`).join("")}</select></label>
 ${desktopMode ? '<input hidden type="checkbox" id="desktop"><p>默认仅在应用内提醒。需要关窗后继续接收系统通知，请开启后台常驻。</p>' : `<p><label><input type="checkbox" id="desktop" ${preferences.notify && !d.enabled ? "checked" : ""} onchange="if(this.checked){$('resident').checked=false;$('login').checked=false}"> 浏览器通知</label><small>保持网页打开，接收公告、评分与临期提醒。</small></p>`}
 <p><label><input type="checkbox" id="resident" ${d.enabled ? "checked" : ""} onchange="if(this.checked)$('desktop').checked=false;else $('login').checked=false"> 后台常驻通知</label><small>关闭窗口后继续同步。请保持本机服务运行，WSL 模式还需保持发行版运行。</small></p>
 <label><input type="checkbox" id="login" ${d.login ? "checked" : ""} onchange="if(this.checked){$('resident').checked=true;$('desktop').checked=false}"> 登录系统时自动启动</label>
 <p>待办按指定时间提醒，不受同步间隔影响。</p>
 ${board.snooze && Date.parse(board.snooze) > Date.now() ? "暂停提醒至 " + fmt(board.snooze) : ""}
 <p class="bad">${esc(board.error)}</p>
 <div class="bar"><button class="primary" onclick="saveSettings()">保存</button> <button onclick="closeBox()">取消</button>
 ${d.enabled ? `<button onclick="api('snooze').then(syncSettings)">稍后提醒 · 1 小时</button>` : ""}</div>
 <hr><div class="bar"><button onclick="verifyFiles()">核验缓存文件</button><button onclick="if(confirm('停止本机服务和定时任务？'))api('exit').then(()=>modal('服务已停止，请重新启动。'))">退出服务</button></div>`);
}
async function saveSettings() {
  const enabled = $("desktop").checked;
  const hours = Math.min(8760, Math.max(1, +$("threshold").value));
  if (
    enabled &&
    (!("Notification" in window) ||
      (await Notification.requestPermission()) !== "granted")
  ) {
    $("err").textContent = "浏览器未允许通知。请在站点权限中开启，或取消勾选。";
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
