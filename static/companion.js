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
    tell("浏览器存储空间不足，未保存本次对话");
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
 <div class="row"><strong>选择草稿自查</strong><button onclick="select('${id}')">查看完整要求</button></div>
 <label class="upload-label"><span>选择或更换文件</span><input type="file" id="upload" ${activeChat ? "disabled" : ""} onchange="checkHere(this.files[0])"></label>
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
      <div class="bar"><button onclick="inlineCheck('${id}')" >检查这项</button>${src(x)}</div></div>`);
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
  const response = await fetch("/api/answer", {
    method: "POST",
    headers: { "X-Canvas": "local", "Content-Type": "application/json" },
    body: JSON.stringify({ staged: true, q: question, ids }),
    signal: AbortSignal.any([
      activeChat.controller.signal,
      AbortSignal.timeout(120000),
    ]),
  });
  if (!response.ok) throw Error("课程资料不可用，请重新同步");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "",
    refs = [],
    text = "",
    complete = false;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      buffer += part.value;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw Error(event.error);
        if (event.refs) refs = event.refs;
        if (event.done) complete = true;
        if (event.text) {
          text += event.text;
          activeChat.partial = text;
          if ($("stream")) {
            $("stream").textContent = text;
            $("history").scrollTop = $("history").scrollHeight;
          }
        }
      }
    }
    if (!complete) throw Error("回答中断，请重试。");
    const cited = [...text.matchAll(/〔(\d+)〕/g)].map((m) => Number(m[1]));
    if (
      refs.length &&
      (!cited.length || cited.some((n) => n < 1 || n > refs.length))
    ) {
      text += "\n引用编号不完整，请展开下方原文复核。";
    }
    historyRows.push(
      `<div class="bubble"><div class="answer">${esc(text)}</div>${refs.map((ref, i) => reference(i, ref)).join("")}</div>`,
    );
  } finally {
    reader.releaseLock();
  }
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
 周次（0 表示未标注）<input type="number" min="0" max="60" id="labelWeek" value="${f.week}">
 类型 <select id="labelType">${["课件", "讲义", "作业附件", "实验资料", "阅读材料", "试题", "视频", "其他"].map((t) => `<option ${f.category === t ? "selected" : ""}>${t}</option>`).join("")}</select>
 <div class="bar"><button onclick="prepare('label',chosen,{week:Number($('labelWeek').value),category:$('labelType').value})">预览修改</button><button onclick="closeBox()">取消</button></div>`);
}
function syncSettings() {
  modal(`<h2>同步与提醒</h2><p>页面打开期间，自动刷新课程动态。关闭浏览器后暂停。</p>
 <label>自动同步 <select id="cadence">${[0, 5, 15, 30, 60].map((n) => `<option value="${n}" ${preferences.minutes === n ? "selected" : ""}>${n ? "每 " + n + " 分钟" : "关闭"}</option>`).join("")}</select></label>
 <p><label><input type="checkbox" style="width:auto" id="desktop" ${preferences.notify ? "checked" : ""}> 桌面提醒：新公告、评分和临期作业</label></p>
 <button class="primary" onclick="saveSettings()">保存</button> <button onclick="closeBox()">取消</button>`);
}
async function saveSettings() {
  const enabled = $("desktop").checked;
  if (
    enabled &&
    (!("Notification" in window) ||
      (await Notification.requestPermission()) !== "granted")
  ) {
    $("err").textContent = "浏览器未允许通知。请在站点权限中开启，或取消勾选。";
    return;
  }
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
