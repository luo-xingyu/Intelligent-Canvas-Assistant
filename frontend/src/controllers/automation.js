let board, refreshJobs;
async function taskCenter(focus = false, target) {
  if (!target && $("service-skills")) {
    closeBox();
    target = $("service-skills");
  }
  const state = await api("dashboard");
  board = state;
  const names = Object.keys(board.skills);
  if (target && !target.isConnected) return;
  renderForm(
    target,
    `<div id="tasks"><div class="row"><h2>技能与任务</h2><button onclick="closeBox()">关闭</button></div>
  <p>在对话中输入「创建技能：查未交作业，再查最新公告」，核对步骤后保存。</p>
  <div class="bar"><button class="primary" onclick="newSkill()">＋ 新建技能</button><button onclick="taskCenter()">刷新进度</button></div>
  <div class="skillCards">${names
    .map((name, i) => {
      const v = board.skills[name];
      return `<div class="line row"><div><strong>${esc(name)}</strong><small>${v.builtin ? "内置" : v.enabled ? "已启用" : "已停用"}${v.minutes ? " · 每 " + v.minutes + " 分钟" : ""}</small><small>${esc(
        v.plan
          .split("\n")
          .map((x) => x.split(" ")[0])
          .join(" → "),
      )}</small></div>
    <div><button onclick="skillAt(${i})">${v.builtin ? "复制编辑" : "编辑"}</button> ${v.builtin ? "" : `<button onclick="skillAt(${i},true)">复制</button>`} <button onclick="runSkill(${i})" ${v.enabled ? "" : "disabled"}>运行</button></div></div>`;
    })
    .join("")}
  </div><h3>最近任务</h3><div id="jobList"></div></div>`,
  );
  renderJobs();
  if (focus) $("jobList").scrollIntoView({ block: "start" });
}
function renderJobs() {
  if (!$("jobList")) return;
  clearTimeout(refreshJobs);
  $("jobList").innerHTML =
    board.jobs
      .map(
        (j, i) => `<div class="line">
    <div class="row"><strong>${esc(j.name)}</strong><em>${esc(j.status)} · ${j.log.length}/${j.lines.length}</em></div>
    <small>${fmt(j.at)} · ${esc(j.error || j.lines[j.log.length] || "")}</small>
    ${j.log.length ? `<details><summary>执行记录</summary>${j.log.map((l) => `<p>${fmt(l.at)} · ${esc(l.step)}</p><pre>${esc(l.text)}</pre>`).join("")}</details>` : ""}
    ${j.status === "待确认" ? `<button class="primary" onclick="reviewJob(${i})">核对并确认</button>` : ""}
    ${j.status === "失败" ? `<button onclick="jobAction(${i},'retry')">从失败步骤重试</button>` : ""}
    ${["失败", "等待", "运行中", "待确认"].includes(j.status) ? `<button onclick="jobAction(${i},'cancel')">取消后续步骤</button>` : ""}
    </div>`,
      )
      .join("") || "<small>运行技能后，进度和结果会保存在这里。</small>";
  if (board.jobs.some((j) => ["等待", "运行中"].includes(j.status)))
    refreshJobs = setTimeout(async () => {
      const target = $("jobList");
      if (!target) return;
      const updated = await api("dashboard");
      if (target === $("jobList")) {
        board.jobs = updated.jobs;
        renderJobs();
      }
    }, 1200);
}
function skillAt(i, copy = false) {
  const name = Object.keys(board.skills)[i],
    v = board.skills[name];
  editSkill(
    { ...v, name: v.builtin || copy ? name + " 副本" : name },
    !v.builtin && !copy,
  );
}
function newSkill() {
  modal(`<h2>想让助手做什么？</h2><textarea rows="4" id="goal" placeholder="例如：先同步课程，找出未来三天未交的作业，列出每项要求，再看最新公告。"></textarea>
 <small>${data.model === "本地规则" ? "未配置模型，使用本地规则生成简单组合。" : "由 " + esc(data.model) + " 生成步骤。核对后再保存。"}</small>
 <div class="bar"><button class="primary" onclick="generateSkill(this)">生成技能</button><button onclick="editSkill({})">从操作列表选择</button><button onclick="taskCenter()">取消</button></div>`);
  $("goal").focus();
}
async function generateSkill(btn, editing = false) {
  const goal = $("goal"),
    q = goal.value.trim();
  if (!q) return ($("err").textContent = "请描述希望助手完成的任务");
  btn.disabled = true;
  btn.textContent = "正在生成步骤…";
  try {
    const name = editing ? $("skillName").value : "";
    const draft = await api("generate", {
      q: editing ? "修改以下技能：" + skillText() + "。修改需求：" + q : q,
    });
    if (goal !== $("goal") || !$("box").open) return;
    if (editing) {
      draft.name = name || draft.name;
      draft.enabled = $("skillOn").checked;
      draft.minutes = +$("interval").value;
    }
    editSkill(draft, editing && $("skillName").readOnly);
  } finally {
    btn.disabled = false;
    btn.textContent = editing ? "按要求修改" : "生成技能";
  }
}
const toolNames = {
  同步: "同步课程",
  作业: "查找作业",
  要求: "提取作业要求",
  公告: "查找公告",
  评分: "查看评分",
  资料: "查找资料",
  待办: "预览待办",
  下载: "打包下载",
  合并: "合并资料",
  摘要: "生成摘要",
};
const parents = {
  要求: "作业",
  待办: "公告",
  下载: "资料",
  合并: "资料",
  摘要: "资料",
};
const choices = {
  作业: ["未交", "未来三天未交", "本周未交", "下周未交", "已提交", "全部"],
  公告: ["最新", "最新会议", "最新考试", "全部"],
  评分: ["最新", "全部"],
  资料: ["课件", "讲义", "试题", "实验资料", "阅读材料", "作业附件"],
};
let planSteps = [];
function skillText() {
  return planSteps.map((x) => x.join(" ").trim()).join("\n");
}
function renderSteps() {
  const tail = planSteps.at(-1)?.[0];
  const locked = ["待办", "下载", "合并", "摘要"].includes(tail);
  const tools = Object.keys(toolNames).filter(
    (t) => !parents[t] || parents[t] === tail,
  );
  $("skillPlan").innerHTML =
    planSteps
      .map(([tool, arg], i) => {
        const opts = choices[tool];
        return `<div class="step"><b>${i + 1}</b><strong>${toolNames[tool]}</strong>
 ${opts ? `<select aria-label="筛选条件" onchange="planSteps[${i}][1]=this.value;renderSteps()">${[...new Set([arg, ...opts, ...(tool === "资料" ? [...new Set(all("f").map((x) => x.course))].flatMap((c) => opts.map((o) => c + o)) : [])])].map((o) => `<option value="${esc(o)}">${esc(o || "全部")}</option>`).join("")}</select>` : `<small>${tool === "同步" ? "读取最新课程" : "使用上一步结果"}</small>`}
 <button aria-label="删除步骤" onclick="removeStep(${i})">×</button></div>`;
      })
      .join("") +
    (!locked && planSteps.length < 12
      ? `<div class="bar"><select aria-label="选择操作" id="toolChoice">${tools.map((k) => `<option value="${k}">${toolNames[k]}</option>`).join("")}</select><button onclick="addStep()">＋ 添加一步</button></div>`
      : "<small>已到最后一步</small>");
  if (locked) {
    $("interval").value = 0;
  }
  $("interval").disabled = locked;
  $("saveSkill").disabled = !planSteps.length;
}
function addStep() {
  const tool = $("toolChoice").value;
  planSteps.push([tool, choices[tool]?.[0] || ""]);
  renderSteps();
}
function removeStep(i) {
  planSteps.splice(i, parents[planSteps[i + 1]?.[0]] ? 2 : 1);
  renderSteps();
}
function editSkill(v, existing = false) {
  planSteps = (v.plan || "")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [t, ...args] = l.split(" ");
      return [t, args.join(" ")];
    });
  modal(`<h2>${existing ? "编辑技能" : "核对技能"}</h2>
 <label>名称<input id="skillName" maxlength="40" value="${esc(v.name)}" ${existing ? "readonly" : ""}></label>
 <strong>按顺序执行</strong><div id="skillPlan"></div>
 ${data.model !== "本地规则" ? '<div class="bar"><input class="grow" style="width:200px;margin:0" placeholder="告诉助手怎么改，例如只看下周" id="goal"><button onclick="generateSkill(this,true)">按要求修改</button></div>' : ""}
 <p><label><input type="checkbox" id="skillOn" ${v.enabled === false ? "" : "checked"}> 启用</label>　
 <select id="interval">${[0, 15, 60, 1440].map((n) => `<option value="${n}" ${v.minutes === n ? "selected" : ""}>${n ? "每 " + n + " 分钟" : "仅手动运行"}</option>`).join("")}</select></p>
 <small>试运行跳过写入。定时执行可能下载资料或调用模型。</small>
 <div class="bar"><button class="primary" id="saveSkill" onclick="storeSkill()">保存</button><button onclick="storeSkill('test')">试运行</button>${existing ? "<button onclick=\"storeSkill('delete')\">删除</button>" : ""}<button onclick="taskCenter()">返回</button></div>`);
  renderSteps();
}
async function storeSkill(mode) {
  const v = {
    create: !$("skillName").readOnly,
    name:
      $("skillName").value.trim() ||
      planSteps
        .map((x) => toolNames[x[0]])
        .join(" · ")
        .slice(0, 40),
    plan: skillText(),
    minutes: +$("interval").value,
    enabled: $("skillOn").checked,
  };
  if (mode === "delete" && !confirm("删除这个技能？已创建的任务会保留。"))
    return;
  if (mode === "test") {
    const result = await api("run", { ...v, test: true });
    $("err").textContent = "试运行已加入任务列表。";
    const wait = async () => {
      if (!$("skillPlan") || !$("box").open) return;
      const j = (await api("dashboard")).jobs.find((x) => x.id === result.id);
      if (!j || !$("skillPlan")) return;
      $("err").textContent =
        j.status +
        " · " +
        (j.error || j.log.map((l) => l.step + "：" + l.text).join(" / "));
      if (["等待", "运行中"].includes(j.status)) setTimeout(wait, 1000);
    };
    return wait();
  }
  await api("skill", { ...v, delete: mode === "delete" });
  await taskCenter();
}
async function runSkill(i) {
  await api("run", { name: Object.keys(board.skills)[i] });
  await taskCenter(true);
}
async function jobAction(i, op) {
  await api("job", { id: board.jobs[i].id, op });
  await taskCenter(true);
}
async function reviewJob(i) {
  pending = await api("preview", { token: board.jobs[i].token });
  displayPreview();
}
async function retryExport(token) {
  pending = await api("retry", { token });
  displayPreview();
}
async function verifyFiles() {
  if (!confirm("将重新下载所有已缓存的课程文件逐字节核验。继续吗？")) return;
  tell("正在核验已缓存文件…");
  data = await api("sync", { verify: true });
  items = data.items;
  show(2);
  modal(
    "<h2>文件核验</h2>" +
      (all("f")
        .filter((x) => x.verification)
        .map((x) => "<p>" + esc(x.name + " · " + x.verification) + "</p>")
        .join("") || "未发现已缓存文件的内容变化。") +
      '<button onclick="closeBox()">关闭</button>',
  );
}
