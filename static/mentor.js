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
function dock(ids = null, q = "", selection = "", provider="default") {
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
  if (window.workspace) { closeBox(); return workspace.mentor(referenceIds,q,selectedExcerpt,provider); }
  modal(
    `<div class="mentor" ondragover="event.preventDefault()" ondrop="event.preventDefault();addText(event.dataTransfer.files[0])"><div class="row"><h2>${icon("sparkles")} 随课问答</h2><button onclick="mentorAbort?.abort();closeBox()">关闭</button></div><div class="bar"><input id="refQuery" class="grow" placeholder="@ 搜索课程、作业和资料" oninput="pickRefs()" onfocus="pickRefs()"><select id="answerProvider" aria-label="回答方式" onchange="providerHint()"><option value="default">${esc(data.model)}</option><option value="codex">Codex CLI</option></select></div><div id="refChoices"></div><div id="chips" class="bar"></div>${selectedExcerpt ? `<details><summary>选中文字 · ${selectedExcerpt.length} 字</summary><pre>${esc(selectedExcerpt)}</pre></details>` : ""}<label class="link">附加文本或字幕<input type="file" accept=".md,.txt,.srt,.vtt,.csv,.py" onchange="addText(this.files[0])"></label><small id="attached"></small><div id="tutorResult"></div><form onsubmit="event.preventDefault();tutorAsk()"><textarea id="question" rows="3" placeholder="问一个问题，或输入 @ 选择来源" oninput="if(this.value.endsWith('@')){$('refQuery').focus()}" required>${esc(q)}</textarea><small id="sendHint"></small><div class="bar"><button class="primary" id="sendTutor">发送 ↑</button><button type="button" onclick="copyContext()">复制给外部助手</button><button type="button" onclick="sessions()">问答记录</button><button type="button" onclick="studyPlan()">安排复习</button></div></form></div>`,
  );
  $("answerProvider").value=provider;
  providerHint();
  chips();
  if (!referenceIds.length && !selectedExcerpt) $("refQuery").focus();
  else $("question").focus();
}
function chips() {
  $("chips").innerHTML = referenceIds
    .map(
      (i) =>
        `<button onclick="referenceIds=referenceIds.filter(x=>x!=='${i}');chips()">${{ g: "反馈", n: "公告", a: "作业", f: "资料" }[items[i].kind]} · ${esc(items[i].name)} ×</button>`,
    )
    .join("");
}
function pickRefs() {
  const q = $("refQuery").value.toLowerCase();
  $("refChoices").innerHTML = Object.values(items)
    .filter(
      (x) =>
        !referenceIds.includes(x.id) && (x.course + x.name).toLowerCase().includes(q),
    )
    .slice(0, 25)
    .map(
      (x) =>
        `<button class="entry" onclick="addRef('${x.id}')">${esc(x.course)} · ${esc(x.name)}</button>`,
    )
    .join("");
}
function addRef(id) {
  if (referenceIds.length >= 12) {
    $("err").textContent = "最多选择 12 份";
    return;
  }
  referenceIds.push(id);
  chips();
  $("refChoices").innerHTML = $("refQuery").value = "";
  $("question").focus();
}
async function copyContext() {
  await navigator.clipboard.writeText(
    [
      $("question").value,
      ...referenceIds.map(
        (i) => items[i].name + "\n" + (items[i].body || items[i].module || ""),
      ),
      selectedExcerpt,
    ].join("\n\n"),
  );
  $("err").textContent =
    "已复制问题、来源标题和可见正文，可粘贴到 Codex 等工具。";
}
async function tutorAsk() {
  let q = $("question").value.trim(),
    ids = [...referenceIds],
    out = $("tutorResult");
  if (mentorAbort) {
    mentorAbort.abort();
    return;
  }
  if (!q) { $("question").focus(); $("err").textContent="请填写问题"; return; }
  const codex=$("answerProvider").value==="codex"
  if (codex && !confirm("通过本机 Codex CLI 发送本次问题"+(ids.length?"及 "+ids.length+" 份引用材料的相关片段":"")+(selectedExcerpt?"和附加文字":"")+"？使用 Codex 账号额度。")) return;
  if (!codex && !ids.length && !selectedExcerpt) {
    closeBox();
    show(3);
    ask(q);
    return;
  }
  $("err").textContent = "";
  $("refChoices").innerHTML = "";
  $("sendTutor").textContent = "停止";
  out.innerHTML = '<i class="spinner"></i> 正在读取引用资料…';
  mentorAbort = new AbortController();
  const key=crypto.randomUUID();
  const active=mentorAbort;
  if(codex){
    out.textContent="Codex 正在回答…";
    active.signal.addEventListener("abort",()=>api("codex",{op:"cancel",key}).catch(()=>{}),{once:true})
  }
  const onClose=()=>active.abort();
  $("box").addEventListener("close",onClose,{once:true});
  $("answerProvider").disabled=true;
  try {
    const r = await api(
      "tutor",
      { ids, q, selection: selectedExcerpt, provider:codex?"codex":"default",consent:codex,key },
      mentorAbort.signal,
    );
    const html = (await api("mathText", { text: r.answer })).html;
    out.innerHTML =
      html +
      r.refs
        .map(
          (v, n) =>
            `<details><summary>[${n + 1}] ${esc(v.name)} · ${esc(v.location)}</summary><p>${esc(v.text)}</p>${items[v.id] ? `<button onclick="jump('${v.id}')">打开来源</button>` : ""}</details>`,
        )
        .join("");
    typeset(out);
    write(
      "answers",
      [{ q, answer: r.answer, ids }, ...read("answers")].slice(0, 30),
    );
  } catch (e) {
    out.textContent = e.name === "AbortError" ? "已停止" : e.message;
  } finally {
    $("box").removeEventListener("close",onClose)
    if($("answerProvider"))$("answerProvider").disabled=false;
    mentorAbort = null;
    if ($("sendTutor")) $("sendTutor").textContent = "再次生成";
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
    sessions();
  }
}
function removeSession(i) {
  let list = read("sessions");
  list.splice(i, 1);
  write("sessions", list);
  sessions();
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
async function related(id) {
  let x = items[id];
  filters = [x.course, "", ""];
  fileText = fileFolder = "";
  fileMode = "全部";
  query = x.name;
  hits = null;
  show(2);
  $("q").form.requestSubmit();
}

async function addText(f) {
  if (!f) return;
  if (!/\.(md|txt|srt|vtt|csv|py)$/i.test(f.name))
    return ($("err").textContent = "仅支持文本、字幕、CSV 和 Python 源码");
  selectedExcerpt = (await f.slice(0, 20000).text()).slice(0, 4500);
  $("attached").textContent =
    f.name + " · 将发送前 " + selectedExcerpt.length + " 字，替换当前选中文字";
}
