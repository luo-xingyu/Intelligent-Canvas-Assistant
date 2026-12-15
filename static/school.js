function schoolEntry(site) {
  const video = site === "video";
  return `<section class="panel row"><div><strong>${video ? "录播资料库" : "云盘目录"}</strong><p>${video ? "按课次批量保存多机位录像、课件 PDF 和字幕。" : "浏览个人空间，上传前可选择目标文件夹。"}</p></div><div class="bar"><button class="primary" onclick="schoolOpen('${site}')">${video ? "选择课次" : "浏览目录"}</button>${video ? '<button onclick="schoolJobs()">下载进度</button>' : ""}</div></section>`;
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
   ${select ? `<div class="bar"><label><input type="checkbox" id="allLessons">全选</label>${["字幕", "课件", "录像"].map((k) => `<label><input name="artifact" type="checkbox" value="${k}" ${k === "录像" ? "" : "checked"}>${k}</label>`).join("")}<button class="primary" id="saveLessons">保存所选课次</button></div><p>录像包含全部机位，可能占用数 GB。</p>` : ""}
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
