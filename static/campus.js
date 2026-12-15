// Only the native host handles /native/ routes. School sign-in stays in its own window.
const desktopMode = new URLSearchParams(location.search).get("desktop") === "1";
function campus(path) {
  if (window.workspace?.native(path)) return;
  if (desktopMode) {
    location.assign("/native/" + path);
    return;
  }
  const parts = path.split("/");
  const url =
    path === "pan"
      ? "https://pan.sjtu.edu.cn/"
      : path === "recordings"
        ? "https://oc.sjtu.edu.cn/accounts/1/external_tools/3136?launch_type=global_navigation"
        : parts[0] === "video"
          ? `https://oc.sjtu.edu.cn/courses/${parts[1]}/external_tools/${parts[2]}`
          : null;
  if (url) window.open(url, "_blank", "noopener");
  else tell("请通过桌面启动器打开知课，或下载原件后在交大云盘中上传。");
}
function openCloud(key) {
  const name = items[key]?.name || "已生成的资料压缩包";
  modal(`<h2>上传到交大云盘</h2><strong>${esc(name)}</strong>
  <p>选择个人空间中的目标文件夹，同名文件会自动重命名。请确认课程资料允许上传。</p>
  <p>使用官方窗口时：${desktopMode ? "按窗口顶部提示选择文件，再在云盘点击「上传文件」。请在传输完成前保持窗口打开。" : "当前为浏览器模式，请先下载文件，再到交大云盘选择上传。"}</p>
  <div class="bar">${items[key]?`<button class="primary" onclick="schoolOpen('pan','', '${key}')">选择云盘目录</button>`:""}<button onclick="closeBox();campus('${desktopMode ? "upload/" + key : "pan"}')">打开交大云盘</button>
  <button onclick="closeBox()">取消</button></div>`);
}
function cloudAction(key) {
  return `<button class="toCloud" onclick="openCloud('${key}')">上传到交大云盘</button>`;
}
function campusHeader(title, description, button, path) {
  return `<div class="panel campusHeader row"><div><h2>${title}</h2><p>${description}</p></div><button class="primary" onclick="campus('${path}')">${button} ↗</button></div>`;
}
function recordingPage() {
  const courses = Object.entries(data.courses || {}).filter(
    ([cid, name]) =>
      (!videoCourse || name === videoCourse) && /^\d+$/.test(cid),
  );
  const videos = all("f").filter(
    (x) =>
      (!videoCourse || x.course === videoCourse) &&
      /\.(mp4|webm|mov|m4v|ogv)$/i.test(x.name),
  );
  return (
    campusHeader(
      "课堂回放",
      "首次观看需登录 jAccount。兼容的播放器右下方可打开「知课 · 随堂笔记」。",
      "全部录播空间",
      "recordings",
    ) +
    schoolEntry("video") + `<section class="panel campusList"><div class="row"><h3>我的课程</h3><button onclick="videoCourse='';show(4)">全部课程</button><small>${courses.length} 门</small></div>
 ${
   courses
     .map(
       ([cid, name]) =>
         `<div class="line row"><strong>${esc(name)}</strong><div class="bar" id="tool-${cid}"><button onclick="getRecording('${cid}',this)">查看录屏</button></div></div>`,
     )
     .join("") ||
   '<p class="muted">暂无已同步的交大课程，可直接打开上方录播空间。</p>'
 }</section>
 ${videos.length ? `<section class="panel campusList"><h3>课程视频文件</h3>${videos.map((f) => `<div class="line row"><div><strong>${esc(f.name)}</strong><small>${esc(f.course)}</small></div><button onclick="previewFile('${f.id}')">播放</button></div>`).join("")}</section>` : ""}`
  );
}
async function getRecording(cid, button) {
  button.disabled = true;
  button.textContent = "正在查找…";
  try {
    const tools = await api("videoTools", { cid });
    const target = $("tool-" + cid);
    if (!target) return;
    target.innerHTML = tools.length
      ? tools
          .map(
            (x) =>
              `<button onclick="campus('video/${cid}/${x.tool}')">${esc(x.label)} ↗</button>`,
          )
          .join("")
      : "<small>本课程未开放录屏入口</small>";
    if (tools.length === 1 && desktopMode)
      campus("video/" + cid + "/" + tools[0].tool);
  } catch (e) {
    button.disabled = false;
    button.textContent = "重试";
    tell(e.message);
  }
}
function cloudPage() {
  const courses = [...new Set(all("f").map((x) => x.course))];
  return (
    campusHeader(
      "个人空间",
      "登录后可管理个人文件、从电脑上传，或将下面的课程资料传到指定目录。",
      "打开我的云盘",
      "pan",
    ) +
    schoolEntry("pan") + `<section class="panel campusList"><div class="row"><h3>从课程资料上传</h3><button onclick="storagePanel()">云盘同步目录</button></div>
 <div class="bar"><select id="panCourse" aria-label="筛选课程" onchange="filterCloud()"><option value="">全部课程</option>${courses.map((x) => `<option>${esc(x)}</option>`).join("")}</select>
 <input class="grow" type="search" id="panQuery" oninput="filterCloud()" placeholder="搜索文件名"></div>
 <div id="panFiles">${cloudRows(all("f"))}</div></section>`
  );
}
function cloudRows(rows) {
  return (
    rows
      .map(
        (f) =>
          `<div class="line row"><div><strong>${esc(f.name)}</strong><small>${esc(f.course)}${f.size ? " · " + (f.size / 1048576).toFixed(2) + " MB" : ""}</small></div><div><button onclick="previewFile('${f.id}')">预览</button> ${cloudAction(f.id)}</div></div>`,
      )
      .join("") || '<p class="muted">没有匹配的课程资料。</p>'
  );
}
function filterCloud() {
  const q = $("panQuery").value.trim().toLowerCase(),
    course = $("panCourse").value;
  $("panFiles").innerHTML = cloudRows(
    all("f").filter(
      (f) =>
        (!course || f.course === course) && f.name.toLowerCase().includes(q),
    ),
  );
}
