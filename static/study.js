const icon = (k) => glyphs[k] || "",
  read = (k, def = []) =>
    JSON.parse(localStorage.getItem(historyKey + "." + k) || "null") ?? def,
  write = (k, v) =>
    { localStorage.setItem(historyKey + "." + k, JSON.stringify(v)); window.workspace?.saved(k,v); };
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
function compact() {
  localStorage.rail = document.body.classList.toggle("rail") ? "1" : "0";
}
function theme() {
  document.body.classList.toggle(
    "night",
    localStorage.theme === "dark" ||
      (localStorage.theme === "system" &&
        matchMedia("(prefers-color-scheme: dark)").matches),
  );
  document.body.style.fontSize = (localStorage.font || 15) + "px";
}
function initStudent() {
  if (window.workspace) {if(localStorage.updates==="yes" && Date.now()-Number(localStorage.lastUpdate||0)>86400000)checkRelease();return;}
  theme();
  document.body.classList.toggle("rail", localStorage.rail === "1");
  $("collapse").innerHTML = icon("panel-left");
  $("settingsLink").innerHTML = icon("settings") + "<span>设置</span>";
  $("settingsLink").title = "设置";
  if (
    localStorage.updates === "yes" &&
    Date.now() - Number(localStorage.lastUpdate || 0) > 86400000
  )
    checkRelease();
}
function navigation(i) {
  let map = [
    "clipboard-list",
    "bell",
    "folders",
    "message-circle",
    "video",
    "cloud",
    "house",
    "book-open",
    "calendar-days",
    "graduation-cap",
    "download",
  ];
  $("nav").innerHTML = [6, 7, 0, 8, 2, 4, 9, 1, 3, 5, 10]
    .map(
      (n) =>
        `${n === 3 ? "<hr>" : ""}<button id="nav${n}" title="${tabs[n]}" class="${i === n ? "active" : ""}" onclick="${n === 7 ? "course='';" : ""}show(${n})">${icon(map[n])}<span>${tabs[n]}</span>${n === 0 ? `<em>${all("a").filter((x) => !x.submitted).length}</em>` : ""}</button>`,
    )
    .join("");
  $("settingsLink").classList.toggle("active", i === 11);
}
function welcome(n) {
  const steps = [
    [
      "连接你的 Canvas",
      "验证账号后，作业、公告和资料会自动同步。",
      "连接 Canvas",
      "localStorage.onboardingComplete=1;connections()",
    ],
    [
      "选择保存位置",
      "下载将按课程和原始文件夹整理。也可以稍后在设置中调整。",
      "选择目录",
      "storagePanel()",
    ],
    [
      "启用 AI 助手",
      "选用交大模型或自定义服务。跳过后仍能浏览课程、下载和自查。",
      "配置模型",
      "connections('ai')",
    ],
    [
      "校园服务",
      "录屏、云盘使用学校网页登录，首次打开时分别登录。",
      "打开云盘",
      "campus('pan')",
    ],
    [
      "提醒偏好",
      "默认只在窗口打开时提醒。可以开启常驻，让知课在后台检查待办。",
      "同步与提醒",
      "syncSettings()",
    ],
  ];
  const [h, p, b, a] = steps[n];
  modal(
    `<div class="intro"><img width="46" src="/static/zhike.svg"><small>知课　/　首次设置　${n + 1} / 5</small><h2>${h}</h2><p>${p}</p><div class="bar"><button class="primary" onclick="localStorage.introStep=${n + 1};${a}">${b}</button><button onclick="${n === 4 ? "finishIntro()" : "welcome(" + (n + 1) + ")"}">${n === 4 ? "开始使用" : "下一步"}</button><button onclick="finishIntro()">${data.live ? "稍后设置" : "先体验演示课程"}</button></div></div>`,
  );
}
function resumeIntro() {
  const next = Number(localStorage.introStep);
  delete localStorage.introStep;
  if (next < 5) welcome(next);
  else finishIntro();
}
document.getElementById("box").addEventListener("close", () => {
  if (localStorage.introStep && !$("box").open) resumeIntro();
});
function finishIntro() {
  localStorage.onboardingComplete = 1;
  delete localStorage.introStep;
  closeBox();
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
  return `<button class="entry" onclick="jump('${x.id}')"><i class="square c${courses().indexOf(x.course) % 4}">${icon(file ? "file-text" : work ? "clipboard-list" : x.kind === "n" ? "bell" : "graduation-cap")}</i><span><strong>${esc(x.name)}</strong><small>${esc(x.course)}${work ? "　" + (x.due ? fmt(x.due) + " 截止" : "没有截止时间") : x.posted ? "　" + fmt(x.posted) : ""}</small></span>${work ? statusTag(x) : ""}${icon("chevron-right")}</button>`;
}
function jump(i) {
  closeBox();
  const x = items[i];
  if (x.kind === "a") select(i);
  else if (x.kind === "f") previewFile(i);
  else
    modal(
      `<small>${esc(x.course)}</small><h2>${esc(x.name)}</h2><pre>${esc(x.body)}</pre><div class="bar">${x.kind === "n" ? `<button onclick="todo('${i}')">设置待办</button>` : ""}<button onclick="dock(['${i}'])">问 AI</button>${x.url ? src(x) : ""}<button onclick="closeBox()">关闭</button></div>`,
    );
}
function overview() {
  const due = all("a")
    .filter((x) => !x.submitted)
    .sort(
      (a, b) =>
        workOrder(a) - workOrder(b) || Date.parse(a.due) - Date.parse(b.due),
    );
  const week = due.filter(
    (x) =>
      Date.parse(x.due) >= Date.now() &&
      day(x.due) < day(shift(new Date(), 7)),
  );
  const recent = read("recent")
    .map((id) => items[id])
    .filter(Boolean);
  const news = all("n").sort(
    (a, b) => Date.parse(b.posted) - Date.parse(a.posted),
  );
  return `${!data.live ? '<div class="demo">当前是演示课程，操作不会影响真实账号。<button class="link" onclick="connections()">连接我的 Canvas →</button></div>' : ""}
 <div class="dash"><div><section class="spot"><div class="row"><div>未来 7 天<strong>${week.length} 项待交</strong></div><button onclick="show(8)">学习日历 ${icon("arrow-right")}</button></div><div class="strip">${Array.from(
   { length: 7 },
   (_, i) => {
     let d = shift(new Date(), i),
       n = week.filter((x) => day(x.due) === day(d)).length;
     return `<button class="${i === 0 ? "today" : ""}" onclick="dateFocus=shift(new Date(),${i});show(8)">${i ? "日一二三四五六"[d.getDay()] : "今天"}<b>${d.getDate()}</b><span>${n ? "●".repeat(Math.min(3, n)) : "　"}</span></button>`;
   },
 ).join("")}</div></section>
 <section class="panel">${titleRow("下一步要做", "全部作业", "show(0)")}${due.slice(0, 5).map(itemRow).join("") || "没有待交作业"}</section>
 ${
   read("events").some((e) => Date.parse(e.due) > Date.now())
     ? `<section class="panel">${titleRow("我的安排", "进入日历", "show(8)")}${read(
         "events",
       )
         .filter((e) => Date.parse(e.due) > Date.now())
         .sort((a, b) => Date.parse(a.due) - Date.parse(b.due))
         .slice(0, 4)
         .map((e) => `<div class="line">${fmt(e.due)}　${esc(e.name)}</div>`)
         .join("")}</section>`
     : ""
 }
 <section class="panel">${titleRow("继续阅读", "课程资料", "show(2)")}${recent.slice(0, 4).map(itemRow).join("") || "<small>打开一份课件后，可在这里继续阅读。</small>"}</section></div>
 <div><section class="panel">${titleRow("我的课程", "全部", "show(7)")}${courses().slice(0, 6).map(courseRow).join("")}</section><section class="panel">${titleRow("最新公告", "通知", "show(1)")}${news.slice(0, 4).map(itemRow).join("") || "没有新公告"}</section>
 <section class="panel">${titleRow("复习助手")}<p>选一门课，把课件、公告和作业反馈放在一起，生成带出处的复习提纲。</p><button onclick="review()">选择课程 ${icon("sparkles")}</button></section></div></div>`;
}
function courseRow(c, i) {
  return `<button class="entry" onclick="enterCourse(${i})"><i class="square c${i % 4}">${esc(c.slice(0, 1))}</i><span><strong>${esc(c)}</strong><small>${all("a").filter((x) => x.course === c && !x.submitted).length} 项待交 · ${all("f").filter((x) => x.course === c).length} 份资料</small></span>${icon("chevron-right")}</button>`;
}
function enterCourse(i) {
  course = courses()[i];
  courseTab = "a";
  show(7);
}
function courseSpace() {
  if (!course)
    return `<div class="panel">${courses().map(courseRow).join("")}</div>`;
  const list = all(courseTab).filter((x) => x.course === course);
  return `<section class="panel"><button class="link" onclick="course='';show(7)">← 所有课程</button><h2>${esc(course)}</h2><div class="bar tabs">${Object.entries(
    { a: "作业", n: "公告", f: "资料", g: "成绩" },
  )
    .map(
      ([k, v]) =>
        `<button aria-pressed="${k === courseTab}" onclick="courseTab='${k}';show(7)">${v}</button>`,
    )
    .join(
      "",
    )}<button onclick="videoCourse=course;show(4)">录屏</button><button onclick="review(course)">复习这门课</button></div>${list.map(itemRow).join("") || "暂无内容"}</section>`;
}
function globalSearch() {
  if (window.workspace) return workspace.search();
  modal(
    `<input id="global" placeholder="搜索课程、资料、公告、作业和反馈" oninput="findGlobal()"><div id="found"></div>`,
  );
  findGlobal();
  $("global").focus();
}
function findGlobal() {
  let q = $("global").value.trim().toLowerCase();
  $("found").innerHTML =
    courses()
      .map((c, i) =>
        c.toLowerCase().includes(q)
          ? `<button class="entry" onclick="closeBox();enterCourse(${i})">${icon("book-open")} ${esc(c)}</button>`
          : "",
      )
      .join("") +
    Object.values(items)
      .filter((x) =>
        [x.name, x.course, x.body, x.module]
          .join(" ")
          .toLowerCase()
          .includes(q),
      )
      .slice(0, 50)
      .map(itemRow)
      .join("") +
    `<button class="link" onclick="closeBox();filters=['','',''];query=$('global').value;show(2);$('q').form.requestSubmit()">继续搜索课件正文 →</button>`;
}
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && data.items) {
    e.preventDefault();
    globalSearch();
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
function calendarView() {
  let d = dateFocus,
    m = calendarMode === "月",
    a = agenda(),
    start = m ? new Date(d.getFullYear(), d.getMonth(), 1) : d;
  start = shift(start, -(start.getDay() + 6) % 7);
  let list = a.filter((x) =>
    calendarMode === "日程" ? day(x.due) >= day(d) : day(x.due) === day(d),
  );
  return `<div class="panel"><div class="bar"><button onclick="changeDate(-1)">‹</button><strong>${d.getFullYear()} 年 ${d.getMonth() + 1} 月</strong><button onclick="changeDate(1)">›</button><button onclick="dateFocus=new Date();show(8)">今天</button>${["月", "周", "日程"].map((t) => `<button class="${t === calendarMode ? "primary" : ""}" onclick="calendarMode='${t}';show(8)">${t}</button>`).join("")}<select onchange="calCourse=this.value;show(8)"><option value="">全部课程</option>${courses()
    .map(
      (c) => `<option ${c === calCourse ? "selected" : ""}>${esc(c)}</option>`,
    )
    .join(
      "",
    )}</select><button onclick="exportCal()">导出 ICS</button>${data.live ? '<button onclick="pullEvents(this)">读取学校日程</button>' : ""}</div>
 ${
   calendarMode === "日程"
     ? ""
     : `<div class="month">${[..."一二三四五六日"].map((v) => "<small>" + v + "</small>").join("")}${Array.from(
         { length: m ? 42 : 7 },
         (_, i) => {
           let t = shift(start, i),
             rows = a.filter((x) => day(x.due) === day(t));
           return `<button class="${day(t) === day(d) ? "focusDay" : ""}" onclick="dateFocus=new Date('${day(t)}T12:00');show(8)">${t.getDate()}${rows
             .slice(0, 2)
             .map(
               (x) =>
                 `<small class="c${Math.max(0, courses().indexOf(x.course)) % 4}">${esc(x.name)}</small>`,
             )
             .join(
               "",
             )}${rows.length > 2 ? "+" + (rows.length - 2) : ""}</button>`;
         },
       ).join("")}</div>`
 }
 ${titleRow(day(d) + (calendarMode === "日程" ? " 起" : ""), "添加日程", "addEvent()")}${list.map((x) => (x.kind === "a" ? itemRow(x) : `<div class="line row"><span>${fmt(x.due)}　${esc(x.name)}</span>${x.local ? `${x.refs ? `<button onclick="openPlan(${x.local})">打开复习材料</button>` : ""}<button onclick="removeEvent(${x.local})">删除</button>` : x.url ? src(x) : ""}</div>`)).join("") || "当天没有安排"}</div>`;
}
function changeDate(n) {
  let d = dateFocus;
  dateFocus =
    calendarMode === "月"
      ? new Date(d.getFullYear(), d.getMonth() + n, 1)
      : shift(d, 7 * n);
  show(8);
}
async function pullEvents(b) {
  b.textContent = "读取中…";
  try {
    events = await api("calendar");
    show(8);
    tell("读取到 " + events.length + " 项校历事件");
  } finally {
    b.textContent = "读取学校日程";
  }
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
function settingsPage() {
  const group = (title, rows) =>
    `<section class="panel"><h2>${title}</h2>${rows.map(([label, desc, fn]) => `<button class="entry" onclick="${fn}"><span><strong>${label}</strong><small>${esc(desc)}</small></span>${icon("chevron-right")}</button>`).join("")}</section>`;
  return `<div class="dash"><div>${group("账号与服务", [
    ["Canvas 账号", data.live ? "已连接" : "演示模式", "connections()"],
    [
      "AI 模型",
      data.model + " · " + (data.rag ? "向量检索" : "基础检索"),
      "connections('ai')",
    ],
    ["外部助手", "Codex CLI · 登录检测、问答测试与 MCP 注册", "agentSetup()"],
    ["云盘与存储", "下载位置、增量同步与目录结构", "storagePanel()"],
    ["同步与提醒", "同步频率、后台常驻、系统自启", "syncSettings()"],
    ["技能与任务", "管理自动化和定时任务", "taskCenter()"],
  ])}</div><div><section class="panel"><h2>外观</h2><div class="bar"><select onchange="localStorage.theme=this.value;theme()">${[
    "浅色",
    "深色",
    "跟随系统",
  ]
    .map((x, i) => {
      let k = ["light", "dark", "system"][i];
      return `<option value="${k}" ${k === localStorage.theme ? "selected" : ""}>${x}</option>`;
    })
    .join(
      "",
    )}</select><select onchange="localStorage.font=this.value;theme()">${[15, 16, 18].map((n) => `<option value="${n}" ${n == localStorage.font ? "selected" : ""}>字号 ${n}</option>`).join("")}</select></div></section>${group(
    `知课 ${esc(data.version)}`,
    [
      ["数据与隐私", "查看模型使用范围", "privacy()"],
      ["配置向导", "重新打开首次设置", "welcome(0)"],
      ["检查更新", "GitHub Releases", "checkRelease(true)"],
    ],
  )}<label><input type="checkbox" ${localStorage.updates === "yes" ? "checked" : ""} onchange="localStorage.updates=this.checked?'yes':'no'"> 每天首次启动检查新版本</label></div></div>`;
}
async function checkRelease(manual = false) {
  try {
    if (manual) tell("正在检查更新…");
    const r = await api("release");
    localStorage.lastUpdate = Date.now();
    if (window.workspace && (r.newer || manual)) return workspace.update(r);
    if (r.newer || manual)
      modal(
        `<h2>${esc(r.message)}</h2>${r.file?`<p>${esc(r.file)} · 下载安装前请保存工作。安装包将与 GitHub 发布摘要核对。</p><button class="primary" onclick="installRelease('${r.version}',this)">下载并安装</button> `:""}<a href="https://github.com/luo-xingyu/Intelligent-Canvas-Assistant/releases" target="_blank">前往 GitHub Releases 手动下载 ↗</a>　<button onclick="closeBox()">关闭</button>`,
      );
  } catch (e) {
    if (manual) tell(e.message || "无法检查更新，请稍后重试");
  }
}

const savePref = write;

async function installRelease(version,button){
 if(!confirm("下载并安装 "+version+"？系统可能要求授权。"))return
 button.disabled=true;button.textContent="正在下载和校验…"
 try{const r=await api("release",{install:version});button.replaceWith(document.createTextNode(r.message))}
 catch(e){button.disabled=false;button.textContent="重试安装";tell(e.message)}
}
