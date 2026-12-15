async function connections(section = "canvas") {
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
  modal(`<div class="connections">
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
    </form></div>`);
  const form = $("connectionForm");
  form.oninput = (e) => {
    form.dataset.changed = "yes";
    $("connectionStatus").textContent = $("err").textContent = "";
    if (canvas && e.target === form.CANVAS_TOKEN && form.CANVAS_TOKEN.value)
      form.MODE.value = "live";
  };
  async function send(test) {
    if (!form.reportValidity()) return;
    const body = Object.fromEntries(new FormData(form));
    const status = $("connectionStatus");
    $("err").textContent = "";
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
        if (data.profile)
          $("mode").textContent =
            (data.live ? "● Canvas 在线" : "● 演示课程") + " · " + data.model;
        if(window.workspace) show(tab);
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
  $("box").addEventListener("close", () => form.reset(), { once: true });
}
