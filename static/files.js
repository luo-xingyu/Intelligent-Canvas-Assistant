let fileMode = "全部",
  fileText = "",
  fileSort = "modified",
  fileFolder = "",
  videoCourse = "",
  jobTimer,
  jobRows = [],
  currentFile = "",
  parts = [],
  memberNames = [];
function size(n) {
  return !n
    ? "—"
    : n < 1048576
      ? Math.ceil(n / 1024) + " KB"
      : (n / 1048576).toFixed(1) + " MB";
}
function locationOf(x) {
  return x.folder || x.module?.split(" · ")[0] || "";
}
function fileManager() {
  let rows = filtered().filter(
    (x) =>
      (!hits || hits.some((h) => h[0] === x.id)) &&
      (!fileFolder ||
        locationOf(x) === fileFolder ||
        locationOf(x).startsWith(fileFolder + "/")) &&
      x.name.toLowerCase().includes(fileText.toLowerCase()),
  );
  const fav = read("stars"),
    recent = read("recent");
  if (fileMode !== "全部")
    rows = rows.filter((x) =>
      (fileMode === "收藏"
        ? fav
        : fileMode === "最近"
          ? recent
          : read("downloads")
      ).includes(x.id),
    );
  rows.sort((a, b) =>
    hits
      ? hits.findIndex((h) => h[0] === a.id) -
        hits.findIndex((h) => h[0] === b.id)
      : fileMode === "最近"
        ? recent.indexOf(a.id) - recent.indexOf(b.id)
        : fileSort === "size"
          ? (b.size || 0) - (a.size || 0)
          : fileSort === "modified"
            ? String(b.modified || "").localeCompare(a.modified || "")
            : String(a[fileSort]).localeCompare(String(b[fileSort]), "zh"),
  );
  window.visible = rows.map((x) => x.id);
  const folderList = [
    ...new Set(
      all("f")
        .filter((x) => !filters[0] || x.course === filters[0])
        .flatMap((x) =>
          locationOf(x)
            .split("/")
            .map((v, i, a) => a.slice(0, i + 1).join("/"))
            .filter(Boolean),
        ),
    ),
  ].sort();
  return `<div class="panel explorer"><div class="bar tabs">${["全部", "收藏", "最近", "已下载"].map((k) => `<button aria-pressed="${fileMode === k}" onclick="fileMode='${k}';show(2)">${k}</button>`).join("")}<input placeholder="按文件名筛选 · 回车" value="${esc(fileText)}" onchange="fileText=this.value;show(2)" class="grow"></div>
 <div class="bar">${fileFilters()}${folderList.length ? `<select onchange="fileFolder=this.value;show(2)"><option value="">所有文件夹</option>${folderList.map((f) => `<option ${f === fileFolder ? "selected" : ""}>${esc(f)}</option>`).join("")}</select>` : ""}<button onclick="resetFiles()">重置</button></div>
 <form class="bar" onsubmit="lookup(event)"><input class="grow" id="q" placeholder="搜课件正文，例如：梯度下降的收敛条件" value="${esc(query)}"><button class="primary">搜索内容</button></form>
 ${folderList.length ? `<details class="folderTree" ${fileFolder ? "open" : ""}><summary>${icon("folder-open")} ${esc(fileFolder || "浏览课程目录")} · ${folderList.length}</summary>${folderList.map((f) => `<button class="entry" data-path="${esc(f)}" style="padding-left:${f.split("/").length * 14}px" onclick="fileFolder=this.dataset.path;show(2)">${icon("folder-open")}${esc(f.split("/").pop())}</button>`).join("")}</details>` : ""}
 <div class="row"><button class="link" onclick="chosen=[...new Set(chosen.concat(visible))];show(2)">全选结果 · ${rows.length}</button><select aria-label="排序" onchange="fileSort=this.value;show(2)">${Object.entries(
   {
     modified: "最近更新",
     name: "文件名",
     size: "文件大小",
     category: "资料类型",
   },
 )
   .map(
     ([k, v]) =>
       `<option value="${k}" ${fileSort === k ? "selected" : ""}>${v}</option>`,
   )
   .join("")}</select></div>
 ${chosen.length ? selectionBar() : ""}
 ${rows.map((x) => `<article class="fileLine" tabindex="0" data-testid="file-${x.id}" onkeydown="if(event.target===this && event.code==='Space'){event.preventDefault();previewFile('${x.id}')}" oncontextmenu="event.preventDefault();fileMenu('${x.id}')" ondblclick="previewFile('${x.id}')"><div class="fileCell"><input type="checkbox" aria-label="选择 ${esc(x.name)}" ${chosen.includes(x.id) ? "checked" : ""} onchange="toggle('${x.id}')"><button class="link" title="收藏" onclick="star('${x.id}')">${fav.includes(x.id) ? "★" : "☆"}</button><span>${fileLink(x)}<small>${esc([x.course, locationOf(x), x.category, x.week ? "第 " + x.week + " 周" : "", x.verification, x.error].filter(Boolean).join(" · "))}</small></span><small>${size(x.size)}</small><small>${x.modified ? fmt(x.modified) : "—"}</small><button class="link" title="下载" onclick="enqueue(['${x.id}'])">${icon("download")}</button><button class="link" onclick="fileMenu('${x.id}')">•••</button></div>${snippets(x, hits)}</article>`).join("") || "<p>没有符合条件的文件。</p>"}</div>`;
}
function resetFiles() {
  filters = ["", "", ""];
  fileFolder = fileText = query = "";
  hits = null;
  fileMode = "全部";
  show(2);
}
function star(id) {
  const fav = read("stars");
  write("stars", fav.includes(id) ? fav.filter((i) => i !== id) : [id, ...fav]);
  show(2);
}
function selectionBar() {
  return `<div class="selection"><div class="bar"><strong>已选 ${chosen.length}</strong><button onclick="enqueue(chosen)">下载到本机</button><button onclick="enqueue(chosen,true)">同步到云盘</button><button onclick="dock(chosen)">问 AI</button><button onclick="editLabels()">修改资料类型</button><button onclick="chosen=[];show(2)">清空</button></div><details><summary>排序、合并与导出</summary>${chosen.map((id, j) => `<div class="row">${esc(items[id].name)} ${j ? `<button onclick="move(${j})">↑</button>` : ""}</div>`).join("")}</details><div class="bar"><input id="folder" aria-label="压缩包内目录" value="复习资料">${["download", "merge", "summary"].map((op) => `<button onclick="prepare('${op}',chosen,{folder:$('folder').value,topic:query})">${ops[op]}</button>`).join("")}</div></div>`;
}
function fileMenu(id) {
  modal(
    `<h3>${esc(items[id].name)}</h3><div class="bar"><button onclick="previewFile('${id}')">预览</button><button onclick="closeBox();enqueue(['${id}'])">下载</button>${cloudAction(id)}<button onclick="dock(['${id}'])">添加到对话</button><button onclick="closeBox()">关闭</button></div>`,
  );
}
async function storagePanel() {
  let s = await api("storage");
  modal(`<h2>下载与存储</h2><form id="storeForm"><label>本地下载目录<input name="local" placeholder="${esc(s.default)}" value="${esc(s.local)}"></label>${desktopMode ? `<button type="button" onclick="campus('local')">选择文件夹…</button>` : ""}<label><input name="mirror" type="checkbox" ${s.mirror ? "checked" : ""}> 同步课程时自动下载全部新增或更新的资料</label>
 <h3>交大云盘客户端</h3><label>本机同步文件夹<input name="cloud" placeholder="选择云盘客户端已同步的目录" value="${esc(s.cloud)}"></label>${desktopMode ? `<button type="button" onclick="campus('cloud')">选择文件夹…</button>` : ""}<label><input name="cloudMirror" type="checkbox" ${s.cloudMirror ? "checked" : ""}> 课程同步后自动写入云盘同步目录</label><p>请填写已有目录的完整路径。按课程保留文件夹，同名不同内容保留两份。云端进度以客户端为准。</p><button class="primary">保存</button> <button type="button" onclick="closeBox()">取消</button></form>`);
  $("storeForm").onsubmit = async (e) => {
    e.preventDefault();
    await api("storage", Object.fromEntries(new FormData(e.target)));
    closeBox();
    tell("存储设置已保存");
  };
}
async function enqueue(ids, cloud = false) {
  if (cloud && !(await api("storage")).cloud) {
    await storagePanel();
    return;
  }
  if (
    cloud &&
    !confirm("将 " + ids.length + " 份资料写入交大云盘同步目录，确认有权上传？")
  )
    return;
  jobRows = await api("queue", { ids, cloud });
  show(10);
}
function transfers() {
  return `<section class="panel">${titleRow("文件任务", "打开下载目录", "api('queue',{op:'open'})")}<p>切换页面不影响传输。退出服务前请等待任务完成。</p><div id="transferList"></div></section>`;
}
async function refreshTransfers(op, key) {
  clearTimeout(jobTimer);
  jobRows = await api("queue", { op, key });
  if (!$("transferList")) return;
  write("downloads", [
    ...new Set([
      ...read("downloads"),
      ...jobRows
        .filter((j) => !j.cloud && ["已下载", "已跳过"].includes(j.status))
        .map((j) => j.id),
    ]),
  ]);
  $("transferList").innerHTML =
    jobRows
      .map(
        (j) =>
          `<div class="line"><div class="row"><strong>${esc(j.name)}</strong><span>${j.status}　${size(j.total)}</span></div><small>${esc(j.error || j.saved || j.path)}</small><div class="bar">${j.status === "传输中" ? (j.total ? `<progress max="${j.total}" value="${j.bytes}"></progress> ${size(j.bytes)} / ${size(j.total)}` : "<progress></progress>") : ""}${({ 传输中: ["pause", "cancel"], 等待: ["pause", "cancel"], 暂停: ["resume", "cancel"], 失败: ["retry"] }[j.status] || []).map((k) => `<button onclick="refreshTransfers('${k}','${j.key}')">${{ pause: "暂停", resume: "继续", cancel: "取消", retry: "重试" }[k]}</button>`).join("")}</div></div>`,
      )
      .join("") || "暂无传输任务";
  if (jobRows.some((j) => ["等待", "传输中"].includes(j.status)))
    jobTimer = setTimeout(refreshTransfers, 750);
}
async function openReader(id, page = 1, member) {
  currentFile = id;
  write("recent", [id, ...read("recent").filter((i) => i !== id)].slice(0, 50));
  const f = items[id],
    ext = f.name.split(".").pop().toLowerCase(),
    url = "/file/" + id;
  modal(
    `<div class="filePreview"><div class="row"><strong>${esc(f.name)}</strong><div class="bar"><button onclick="dock(['${id}'],'',window.getSelection().toString())">问 AI</button>${cloudAction(id)}${window.showDirectoryPicker ? `<button onclick="saveToSyncFolder('${id}',this)">保存到云盘同步目录</button>` : ""}<a download href="${url}">下载原件</a><button onclick="closeBox()">关闭</button></div></div><div id="fileBody">正在读取…</div></div>`,
  );
  const t = $("fileBody");
  if (
    ["mp4", "webm", "mov", "m4v", "ogv", "mp3", "ogg", "wav", "m4a"].includes(
      ext,
    )
  ) {
    player(t, id, url);
    return;
  }
  if (ext === "pdf") {
    t.innerHTML = `<iframe title="PDF 预览" src="${url}#page=${Number(page)}"></iframe>`;
    return;
  }
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) {
    t.innerHTML = `<div class="bar"><button onclick="$('photo').style.rotate=(Number.parseInt($('photo').style.rotate||0)+90)+'deg'">旋转</button><input type="range" min="50" max="250" value="100" oninput="$('photo').style.scale=this.value/100"></div><img id="photo" src="${url}">`;
    return;
  }
  const r = await api("read", { id, member });
  if (t !== $("fileBody")) return;
  if (r.files) {
    memberNames = r.files;
    t.innerHTML = r.files
      .map(
        (v, i) =>
          `<button class="entry" onclick="openReader(currentFile,1,memberNames[${i}])">${icon("file-text")}${esc(v)}</button>`,
      )
      .join("");
    return;
  }
  parts = r.parts;
  t.innerHTML = `<div class="bar">${member ? '<button onclick="openReader(currentFile)">← 压缩包</button>' : ""}${parts.length > 1 ? `<button onclick="turn(-1)">上一页</button><select id="pagePick" onchange="turn(0)">${parts.map(([k], i) => `<option value="${i}">${esc(k)}</option>`).join("")}</select><button onclick="turn(1)">下一页</button>` : ""}</div><div class="paper" id="paper"></div>`;
  turn(page - 1);
}
function turn(delta) {
  let p = $("pagePick"),
    index = p ? Math.max(0, Math.min(parts.length - 1, +p.value + delta)) : 0;
  if (p) p.value = index;
  const html = parts[index]?.[1] || "无可预览的内容";
  $("paper").innerHTML = window.workspace ? workspace.clean(html) : html;
  typeset($("paper"));
}
function player(t, id, url) {
  t.innerHTML = `<video id="movie" controls playsinline src="${url}"></video><div class="bar"><select onchange="$('movie').playbackRate=+this.value">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => `<option value="${v}" ${v === 1 ? "selected" : ""}>${v}×</option>`).join("")}</select><input class="grow" id="note" placeholder="记录当前时间点的重点"><button onclick="saveNote()">记笔记</button></div><label>导入字幕 <input type="file" accept=".srt,.vtt" onchange="importSubs(this.files[0])"></label><div class="bar"><input id="subSearch" oninput="renderTimeline()" placeholder="搜索字幕和笔记"><button onclick="dock([currentFile],'总结这些课堂内容，保留时间点',$('timeline').innerText)">总结选中范围</button></div><div id="timeline"></div>`;
  const v = $("movie");
  v.onloadedmetadata = () => (v.currentTime = read(id + ".time", 0));
  v.ontimeupdate = () => write(id + ".time", v.ended ? 0 : v.currentTime);
  v.onerror = () => tell("此编码不支持，请下载播放");
  renderTimeline();
}
function saveNote() {
  if (!$("note").value) return;
  let key = currentFile + ".notes";
  write(key, [...read(key), [$("movie").currentTime, $("note").value]]);
  $("note").value = "";
  renderTimeline();
}
async function importSubs(f) {
  if (!f) return;
  const key = currentFile + ".subs";
  const text = (await f.text()).replace(/\r/g, "");
  write(
    key,
    text.split(/\n\n+/).flatMap((block) => {
      let m = block.match(
        /(?:(\d+):)?(\d\d):(\d\d)[.,]\d+ -->[^\n]*\n([\s\S]+)/,
      );
      return m ? [[+(m[1] || 0) * 3600 + +m[2] * 60 + +m[3], m[4]]] : [];
    }),
  );
  renderTimeline();
}
function renderTimeline() {
  let q = $("subSearch").value;
  $("timeline").innerHTML = [
    ...read(currentFile + ".notes"),
    ...read(currentFile + ".subs"),
  ]
    .sort((a, b) => a[0] - b[0])
    .filter((x) => x[1].includes(q))
    .map(
      ([t, text]) =>
        `<button class="entry" onclick="$('movie').currentTime=${Number(t)}">${new Date(t * 1000).toISOString().slice(11, 19)}　${esc(text)}</button>`,
    )
    .join("");
}

function setDirectory(key, encoded) {
  if ($("storeForm"))
    $("storeForm").elements[key].value = new TextDecoder().decode(
      Uint8Array.from(atob(encoded), (x) => x.charCodeAt(0)),
    );
}
