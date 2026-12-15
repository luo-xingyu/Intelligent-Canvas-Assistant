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
      if ($("stream")) {
        workspace.markdown($("stream"), text);
        $("history").scrollTop = $("history").scrollHeight;
      }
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
  historyRows.push(
    `<div class="bubble"><div class="answer markdown-answer">${esc(text)}</div>${refs.map((ref, i) => reference(i, ref)).join("")}</div>`,
  );
}
async function followSearch(r) {
  if (!context.length) return;
  if (r.steps?.includes("answer")) await composeAnswer(r.query, context);
  const op = r.steps?.find((k) => ["merge", "download", "summary"].includes(k));
  if (op && tab === 3)
    await prepare(op, context, { folder: "复习资料", topic: r.query });
}
function codexChat(q) {
  const courses = $("courseAccess")?.getAttribute("aria-checked") === "true";
  const history = savedRows.slice(-8).map((x) => ({
    role: x.mine ? "user" : "assistant",
    text: x.text.slice(0, 1800),
  }));
  if (
    !confirm(
      "发送本次问题" +
        (history.length ? "和最近 " + history.length + " 条对话" : "") +
        "给 Codex？" +
        (courses
          ? "本次允许查询课程、作业截止时间、公告和课件标题。"
          : "不读取课程。"),
    )
  )
    return;
  chatDraft = "";
  historyRows.push('<div class="bubble mine">' + esc(q) + "</div>");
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
        if (f.phase && $("phase")) $("phase").textContent = f.phase;
        if (f.delta) {
          activeChat.partial += f.delta;
          if ($("stream")) {
            workspace.markdown($("stream"), activeChat.partial);
          }
          if ($("phase")) $("phase").textContent = "Codex 正在回答…";
        }
      },
    );
    historyRows.push(
      '<div class="bubble"><small>Codex</small><div class="markdown-answer">' +
        esc(activeChat.partial) +
        "</div></div>",
    );
  };
  return runChat(task, () => runChat(task));
}
let activeChat = null,
  retryChat = null,
  chatDraft = "",
  expansion = null;
function chat() {
  const busy = activeChat ? "disabled" : "";
  return `<div class="panel chatPanel">
 <div id="history" role="log">${historyRows.join("")}
 ${inlineId ? card(inlineId) : ""}
 ${activeChat ? `<div class="answer" id="stream">${esc(activeChat.partial)}</div><div class="bubble row" role="status"><span><i class="spinner"></i><span id="phase">${esc(activeChat.phase)}</span> · <span id="elapsed">0</span> 秒</span><button onclick="activeChat.controller.abort()">停止等待</button></div>` : ""}
 ${!busy && retryChat ? '<button onclick="retryChat()">重试</button>' : ""}

 ${!busy && expansion ? `<button onclick="expandSearch()">检索其余 ${expansion.remaining.length} 份资料</button>` : ""}
 </div><form class="composer" onsubmit="event.preventDefault();ask($('input').value)">
 <textarea id="input" data-testid="chat-input" rows="2" onkeydown="if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!activeChat)this.form.requestSubmit()}" oninput="chatDraft=this.value" required placeholder="输入问题，Shift + Enter 换行">${esc(chatDraft)}</textarea>
 <div class="flow"><button type="button" onclick="dock(context,chatDraft,'',read('engine','default'))">@ 引用资料</button>
 ${["未来三天未提交的作业", "未交作业及提交要求", "查看最新公告", "哪些课件讲过梯度下降"].map((t) => `<button type="button" ${busy} onclick="ask(this.textContent)">${t}</button>`).join("")}
 <button class="primary" data-testid="chat-send" ${busy}>${busy ? "处理中…" : "发送 ↑"}</button></div></form></div>`;
}
function redrawChat() {
  if (tab !== 3) return;
  show(3);
  if (!activeChat && $("input")) $("input").focus({ preventScroll: true });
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
  if (read("engine", "default") === "codex") return codexChat(q);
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
