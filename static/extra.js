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
async function agentSetup() {
  const config = await api("agentConfig"),
    v = config.mcpServers.zhike;
  modal(`<h2>接入外部助手</h2><p>保持知课运行。在同一系统的 Codex CLI 终端执行以下命令，或将下方 MCP 配置导入可信客户端。</p>
 <pre>codex mcp add zhike -- "${esc(v.command)}" "${esc(v.args[0])}"</pre><pre id="mcp">${esc(JSON.stringify(config, null, 2))}</pre>
 <p>客户端可以读取课程和文件、发起技能。写入和提交仍需在知课确认。</p>
 <button onclick="navigator.clipboard.writeText($('mcp').textContent).then(()=>this.textContent='已复制')">复制配置</button> <button onclick="closeBox()">关闭</button>`);
}
function studyPlan() {
  const source = refs3.map((i) => items[i]).find(Boolean);
  const name = source?.course || "复习";
  modal(
    `<h2>安排复习 · ${esc(name)}</h2><p>从所选材料安排三次复习。可编辑每次的日期和任务，确认后加入本机学习日历。</p><form id="plan3">${[0, 2, 6].map((n, i) => `<input name="date${i}" type="datetime-local" required value="${day(shift(new Date(), n + 1))}T19:00"><input required name="topic${i}" value="${esc([source?.name || "阅读材料", "完成练习并核对易错点", "回顾笔记并自测"][i])}">`).join("")}<button class="primary">添加 3 次复习</button> <button type="button" onclick="closeBox()">取消</button></form>`,
  );
  $("plan3").onsubmit = (e) => {
    e.preventDefault();
    let form = e.target,
      rows = [0, 1, 2].map((i) => ({
        name: name + " · " + form["topic" + i].value,
        due: form["date" + i].value,
        course: name,
        local: Date.now() + i,
        refs: refs3.slice(),
      }));
    write("events", read("events").concat(rows));
    dateFocus = new Date(rows[0].due);
    calCourse = "";
    closeBox();
    show(8);
  };
}
