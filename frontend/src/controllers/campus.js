// Only the native host handles /native/ routes. School sign-in stays in its own window.
const desktopMode = new URLSearchParams(location.search).get("desktop") === "1";
function campus(path) {
  if (workspace.native(path)) return;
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
  <div class="bar">${items[key] ? `<button class="primary" onclick="schoolOpen('pan','', '${key}')">选择云盘目录</button>` : ""}<button onclick="closeBox();campus('${desktopMode ? "upload/" + key : "pan"}')">打开交大云盘</button>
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
      "打开官方录播空间",
      "recordings",
    ) +
    schoolEntry("video") +
    `<section class="panel campusList"><div class="row"><h3>我的课程</h3><button onclick="videoCourse='';show(4)">全部课程</button><small>${courses.length} 门</small></div>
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
      "打开官方交大云盘窗口",
      "pan",
    ) +
    schoolEntry("pan") +
    `<section class="panel campusList"><div class="row"><h3>从课程资料上传</h3><button onclick="storagePanel()">云盘同步目录</button></div>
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
function schoolEntry(site) {
  const video = site === "video";
  return `<section class="panel row"><div><strong>${video ? "录播资料库" : "云盘目录"}</strong><p>${video ? "按课次批量保存多机位录像、课件 PDF 和字幕。" : "浏览个人空间，上传前可选择目标文件夹。"}</p></div><div class="bar"><button class="primary" onclick="schoolOpen('${site}')">${video ? "选择课次批量下载" : "连接并浏览目录"}</button>${video ? '<button onclick="schoolJobs()">下载进度</button>' : ""}</div></section>`;
}
async function schoolOpen(site, folder = "", upload = "", label = "") {
  const video = site === "video",
    title = video ? "录播资料库" : "我的云盘";
  modal(
    `<div class="row"><h2>${title}</h2><button onclick="closeBox()">关闭</button></div><div id="schoolBody" role="status">正在连接…</div>`,
  );
  const box = $("schoolBody"),
    call = (op, extra = {}) => api("school", { site, op, folder, ...extra });
  const fail = (e) => {
    box.textContent = e.message;
    const retry = document.createElement("button");
    retry.textContent = "重新登录";
    retry.onclick = () => status("login");
    box.append(retry);
  };
  async function status(op) {
    try {
      const r = await call(op);
      if (box !== $("schoolBody")) return;
      if (r.status === "正在登录") {
        box.textContent =
          "请在新窗口完成学校登录。登录成功后，窗口会自动关闭。";
        setTimeout(() => {
          if (box === $("schoolBody")) status("status");
        }, 1200);
        return;
      }
      if (r.status !== "已连接") {
        box.innerHTML = `<p>${esc(r.status)} · 请使用学校账号登录。会话仅保留到知课服务退出。</p><button class="primary">登录${video ? "录播空间" : "交大云盘"}</button>`;
        box.querySelector("button").onclick = () => status("login");
        return;
      }
      box.textContent = "正在读取" + (video ? "录播列表" : "目录") + "…";
      const { rows } = await call("list");
      if (box !== $("schoolBody")) return;
      const select = video && folder;
      box.innerHTML = `<div class="row"><strong>${esc(label || folder || title)} · ${rows.length} 项</strong><button id="schoolBack">${folder ? "上一级" : "断开连接"}</button></div>
   ${upload ? `<p>上传：${esc(items[upload].name)}</p><button class="primary" id="schoolUpload">上传到当前目录</button>` : ""}
   ${select ? `<div class="bar"><label><input type="checkbox" id="allLessons">全选</label><small>多机位录像占用较大，请检查可用空间。</small>${["字幕", "课件", "录像"].map((k) => `<label><input name="artifact" type="checkbox" value="${k}" ${k === "录像" ? "" : "checked"}>${k}</label>`).join("")}<button class="primary" id="saveLessons">保存所选课次</button></div><p>录像包含全部机位，可能占用数 GB。</p>` : ""}
   <div style="max-height:48vh;overflow:auto">${rows.map((x, i) => (x.folder ? `<button class="entry" data-dir="${i}">${icon(video ? "video" : "folder")} ${esc(x.name)}　›</button>` : select ? `<label class="line row"><input name="lesson" type="checkbox" value="${esc(x.id)}"><span class="grow">${esc(x.name)}</span></label>` : `<div class="line row"><span>${esc(x.name)}</span><small>${size(x.size || 0)}</small></div>`)).join("") || "这里暂时没有内容"}</div>`;
      box.querySelectorAll("[data-dir]").forEach(
        (b) =>
          (b.onclick = () => {
            const x = rows[+b.dataset.dir];
            schoolOpen(site, x.id, upload, video ? x.name : x.id);
          }),
      );
      $("schoolBack").onclick = async () => {
        if (!folder) await call("logout");
        schoolOpen(
          site,
          video ? "" : folder.split("/").slice(0, -1).join("/"),
          upload,
        );
      };
      if (!video && folder) {
        const trail = document.createElement("div");
        trail.className = "flow";
        const crumbs = folder.split("/");
        ["个人空间", ...crumbs].forEach((part, i) => {
          const button = document.createElement("button");
          button.textContent = part;
          button.onclick = () =>
            schoolOpen(site, crumbs.slice(0, i).join("/"), upload);
          trail.append(button);
        });
        box.prepend(trail);
      }
      if (upload)
        $("schoolUpload").onclick = async (e) => {
          if (
            !confirm("上传到个人空间 /" + folder + "？同名文件将自动重命名。")
          )
            return;
          e.target.disabled = true;
          try {
            await call("upload", { id: upload, confirm: true });
            schoolOpen(site, folder);
            tell("已上传到交大云盘");
          } catch (err) {
            e.target.disabled = false;
            tell(err.message);
          }
        };
      if (select) {
        $("allLessons").onchange = (e) =>
          box
            .querySelectorAll("[name=lesson]")
            .forEach((b) => (b.checked = e.target.checked));
        $("saveLessons").onclick = async (e) => {
          const chosen = (k) =>
            [...box.querySelectorAll("[name=" + k + "]:checked")].map(
              (b) => b.value,
            );
          const ids = chosen("lesson"),
            types = chosen("artifact");
          if (!ids.length || !types.length) return tell("请勾选课次和下载内容");
          if (
            types.includes("录像") &&
            !confirm("下载 " + ids.length + " 节课的全部机位？请确认空间充足。")
          )
            return;
          e.target.disabled = true;
          try {
            await call("batch", { ids, types });
            schoolJobs();
          } catch (err) {
            tell(err.message);
            e.target.disabled = false;
          }
        };
      }
    } catch (e) {
      fail(e);
    }
  }
  await status("status");
}
function schoolJobs() {
  modal(
    '<div class="row"><h2>录播下载</h2><button onclick="closeBox()">关闭</button></div><p>保存在下载目录的「课程录屏」文件夹。关闭此面板不影响下载。</p><div id="schoolJobs"></div>',
  );
  const box = $("schoolJobs");
  async function poll() {
    if (box !== $("schoolJobs") || !$("box").open) return;
    try {
      const { jobs } = await api("school", { site: "video", op: "jobs" });
      box.innerHTML =
        jobs
          .map(
            (j) =>
              `<div class="line"><strong>${esc(j.name)} · ${j.kind}</strong><p>${j.state}　${esc(j.progress)}</p></div>`,
          )
          .join("") || "暂无下载任务";
      if (jobs.some((j) => ["排队中", "下载中"].includes(j.state)))
        setTimeout(poll, 1000);
    } catch (e) {
      box.textContent = e.message;
    }
  }
  poll();
}
