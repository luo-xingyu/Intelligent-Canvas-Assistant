function codexDock() {
  closeBox();
  write("engine", "codex");
  show(3);
}
function providerHint() {
  const external = $("answerProvider").value === "codex";
  $("sendHint").textContent = external
    ? "本次使用已登录的 Codex。只发送本次问题和选中材料的片段，不会读取历史对话。"
    : "最多 12 份来源。启用模型后将发送相关片段。";
}
async function agentSetup() {
  const config = await api("agentConfig"),
    v = config.mcpServers.zhike;
  modal(`<div class="codexPanel"><div class="row"><h2>Codex CLI</h2><button onclick="closeBox()">关闭</button></div>
 <p>对话助手顶部可切换到 Codex CLI。使用知课对话无需注册 MCP。</p>
 <section><strong>在知课里使用 Codex</strong><p id="cliStatus" role="status">正在检查安装和登录状态…</p>
 <div class="bar"><button class="primary" id="askCodex" onclick="codexDock()" disabled>用 Codex 提问</button><button id="cliProbe" onclick="cliAction('probe')" disabled>测试回答</button><button onclick="cliAction('status')">重新检测</button></div>
 <details><summary>如何安装和登录？</summary><p>在运行知课后端的系统中安装 Codex CLI。WSL 用户请在 WSL 终端执行。安装后重启知课。</p><pre>npm install -g @openai/codex\ncodex login</pre><p>使用 Codex 账号额度，与学校 API Key 分开。</p></details></section>
 <section><strong>高级 · 让终端中的 Codex 查询知课</strong><p id="mcpStatus">检测 MCP 注册状态…</p>
 <div class="bar"><button id="cliRegister" disabled>连接 MCP</button><button onclick="cliAction('test')">测试工具连接</button></div>
 <small>连接后请在新开的 Codex 会话中试问：“通过 zhike 查询未来三天未交的作业。”保持知课运行。提交作业仍需在知课确认。</small></section>
 <div id="cliMessage" role="status"></div>
 <details><summary>手动配置与其他 MCP 客户端</summary><pre>codex mcp add zhike -- "${esc(v.command)}" ${v.args.map((x) => '"' + esc(x) + '"').join(" ")}</pre><pre id="mcp">${esc(JSON.stringify(config, null, 2))}</pre><button onclick="navigator.clipboard.writeText($('mcp').textContent).then(()=>this.textContent='已复制')">复制 MCP 配置</button></details></div>`);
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

function chatEngine() {
  const external = read("engine", "default") === "codex";
  return `<select id="chatEngine" ${activeChat ? "disabled" : ""} aria-label="对话模型" onchange="write('engine',this.value);redrawChat()"><option value="default">知课 · ${esc(data.model)}</option><option value="codex" ${external ? "selected" : ""}>Codex CLI</option></select>${external ? `<label><input type="checkbox" id="courseAccess">允许查课</label>` : ""}`;
}
function codexChat(q) {
  const courses = !!$("courseAccess")?.checked;
  const history = savedRows
    .slice(-8)
    .map((x) => ({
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
    signal.addEventListener(
      "abort",
      () => api("codex", { op: "cancel", key }).catch(() => {}),
      { once: true },
    );
    activeChat.partial = "";
    const res = await fetch("/api/codexChat", {
      method: "POST",
      headers: { "X-Canvas": "local", "Content-Type": "application/json" },
      body: JSON.stringify({ q, history, courses, key, consent: true }),
      signal,
    });
    if (!res.ok) throw Error("无法启动 Codex");
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "",
      done = false;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      pending += chunk.value;
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) {
        const f = JSON.parse(line);
        if (f.error) throw Error(f.error);
        if (f.phase && $("phase")) $("phase").textContent = f.phase;
        if (f.delta) {
          activeChat.partial += f.delta;
          if ($("stream")) $("stream").textContent = activeChat.partial;
          if ($("phase")) $("phase").textContent = "Codex 正在回答…";
        }
        if (f.done) done = true;
      }
    }
    if (!done) throw Error("回答中断，请重试");
    const result = await api("mathText", { text: activeChat.partial }, signal);
    historyRows.push(
      '<div class="bubble"><small>Codex</small>' + result.html + "</div>",
    );
  };
  return runChat(task, () => runChat(task));
}
