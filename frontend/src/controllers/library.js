let videoCourse = "",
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
async function storagePanel(target) {
  let s = await api("storage");
  if (target && !target.isConnected) return;
  renderForm(
    target,
    `<h2>下载与存储</h2><form id="storeForm"><label>本地下载目录<input name="local" placeholder="${esc(s.default)}" value="${esc(s.local)}"></label>${desktopMode ? `<button type="button" onclick="campus('local')">选择文件夹…</button>` : ""}<label><input name="mirror" type="checkbox" ${s.mirror ? "checked" : ""}> 同步课程时自动下载全部新增或更新的资料</label>
 <h3>交大云盘客户端</h3><label>本机同步文件夹<input name="cloud" placeholder="选择云盘客户端已同步的目录" value="${esc(s.cloud)}"></label>${desktopMode ? `<button type="button" onclick="campus('cloud')">选择文件夹…</button>` : ""}<label><input name="cloudMirror" type="checkbox" ${s.cloudMirror ? "checked" : ""}> 课程同步后自动写入云盘同步目录</label><p>请填写已有目录的完整路径。按课程保留文件夹，同名不同内容保留两份。云端进度以客户端为准。</p><button class="primary">保存</button> <button type="button" onclick="closeBox()">取消</button></form>`,
  );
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
  workspace.transfers();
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
  $("box").dataset.testid = "quick-look";
  $("box").addEventListener(
    "close",
    () => {
      $("box").dataset.testid = "action-dialog";
      $("movie")?.pause();
    },
    { once: true },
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
    const folders = new Map();
    r.files.forEach((path, i) => {
      const pieces = path.split("/");
      const name = pieces.pop();
      let parent = t,
        key = "";
      for (const part of pieces) {
        key += "/" + part;
        if (!folders.has(key)) {
          const node = document.createElement("details");
          node.innerHTML = "<summary>" + esc(part) + "</summary>";
          node.style.paddingLeft = "1em";
          parent.append(node);
          folders.set(key, node);
        }
        parent = folders.get(key);
      }
      const file = document.createElement("button");
      file.className = "entry";
      file.innerHTML = icon("file-text") + esc(name);
      file.onclick = () => openReader(id, 1, path);
      parent.append(file);
    });
    return;
  }
  parts = r.parts;
  t.innerHTML = `<div class="bar">${member ? '<button onclick="openReader(currentFile)">← 压缩包</button>' : ""}${parts.length > 1 ? `<button onclick="turn(-1)">上一页</button><select id="pagePick" onchange="turn(0)">${parts.map(([k], i) => `<option value="${i}">${esc(k)}</option>`).join("")}</select><button onclick="turn(1)">下一页</button>` : ""}</div><div class="paper" id="paper"></div>`;
  if (parts.length > 1 && /\.xlsx$/i.test(member || f.name)) {
    const bar = t.querySelector(".bar");
    const tabs = document.createElement("div");
    tabs.className = "flow";
    tabs.setAttribute("role", "tablist");
    bar.after(tabs);
    for (const el of bar.querySelectorAll("button:not(:first-child),select"))
      el.hidden = true;
    if (!member) bar.hidden = true;
    parts.forEach(([name], i) => {
      const button = document.createElement("button");
      button.setAttribute("role", "tab");
      button.textContent = name;
      button.onclick = () => {
        $("pagePick").value = i;
        turn(0);
      };
      tabs.append(button);
    });
  }
  turn(page - 1);
}
function turn(delta) {
  let p = $("pagePick"),
    index = p ? Math.max(0, Math.min(parts.length - 1, +p.value + delta)) : 0;
  if (p) p.value = index;
  document
    .querySelectorAll("#fileBody [role=tab]")
    .forEach((el, i) => el.setAttribute("aria-selected", String(i === index)));
  const html = parts[index]?.[1] || "无可预览的内容";
  $("paper").innerHTML = workspace.clean(html);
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
