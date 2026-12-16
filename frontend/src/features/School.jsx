import { Runtime } from "./Runtime";
import { useEffect, useState } from "react";
import { Button, Checkbox, Empty, Input, Select } from "antd";
import { Video, Cloud, Folder } from "lucide-react";
import {
  api,
  openCloud,
  closeBox,
  campus,
  previewFile,
  tell,
  items,
  modal,
  desktopMode,
  videoCourse,
  all,
} from "./workspace";
export function UploadChoice({ id }) {
  return (
    <>
      <h2>上传到交大云盘</h2>
      <strong>{items[id]?.name || "已生成的压缩包"}</strong>
      <p>
        请选择有权上传的资料。同名文件会自动重命名。
        {desktopMode
          ? "使用官方窗口时，请按窗口顶部提示选择文件，上传完成前请保持窗口打开。"
          : "使用网页版云盘时，请先把文件下载到本地。"}
      </p>
      <div className="flow">
        {items[id] && (
          <Button
            type="primary"
            onClick={() => modal("school", { site: "pan", upload: id })}
          >
            选择云盘目录
          </Button>
        )}
        <Button
          onClick={() => {
            closeBox();
            campus(desktopMode ? "upload/" + id : "pan");
          }}
        >
          打开交大云盘
        </Button>
      </div>
    </>
  );
}
function Recording({ cid, name }) {
  const [tools, set] = useState(),
    [busy, wait] = useState(false);
  return (
    <div className="line row">
      <strong>{name}</strong>
      {tools ? (
        tools.length ? (
          tools.map((x) => (
            <Button
              key={x.tool}
              onClick={() => campus("video/" + cid + "/" + x.tool)}
            >
              {x.label} ↗
            </Button>
          ))
        ) : (
          <small>本课程未开放录屏入口</small>
        )
      ) : (
        <Button
          loading={busy}
          onClick={async () => {
            wait(true);
            try {
              const rows = await api("videoTools", { cid });
              set(rows);
              if (rows.length === 1 && desktopMode)
                campus("video/" + cid + "/" + rows[0].tool);
            } finally {
              wait(false);
            }
          }}
        >
          查看录屏
        </Button>
      )}
    </div>
  );
}
export function CampusContent({ video, data }) {
  const [course, filter] = useState(video ? videoCourse : ""),
    [q, search] = useState("");
  const courses = Object.entries(data.courses || {}).filter(
    ([id, name]) => (!course || name === course) && /^\d+$/.test(id),
  );
  const files = all("f").filter(
    (x) =>
      (!course || course === x.course) &&
      x.name.toLowerCase().includes(q.trim().toLowerCase()) &&
      (!video || /\.(mp4|webm|mov|m4v|ogv)$/i.test(x.name)),
  );
  return (
    <div data-testid="page-content" className="stack">
      <section className="sheet campusHero">
        <div className="flow">
          {video ? <Video /> : <Cloud />}
          <h2>{video ? "课堂回放" : "个人空间"}</h2>
        </div>
        <p>
          {video
            ? "按课次选择录像、课件 PDF 和字幕。首次观看需登录 jAccount。"
            : "浏览交大云盘，选择目标文件夹，或在官方窗口上传电脑中的文件。"}
        </p>
        <div className="flow">
          <Button
            type="primary"
            onClick={() => modal("school", { site: video ? "video" : "pan" })}
          >
            {video ? "选择课次批量下载" : "连接并浏览目录"}
          </Button>
          {video && <Button onClick={() => modal("jobs")}>下载进度</Button>}
          <Button
            type="link"
            onClick={() => campus(video ? "recordings" : "pan")}
          >
            {video ? "打开官方录播空间" : "打开交大云盘"} ↗
          </Button>
        </div>
      </section>
      {video && (
        <section className="sheet">
          <div className="row">
            <h3>我的课程 · {courses.length}</h3>
            {course && <Button onClick={() => filter("")}>全部课程</Button>}
          </div>
          {courses.length ? (
            courses.map(([id, name]) => (
              <Recording key={id} cid={id} name={name} />
            ))
          ) : (
            <Empty description="暂无已同步的交大课程，可直接打开录播空间" />
          )}
        </section>
      )}
      {(!video || files.length > 0) && (
        <section className="sheet">
          <h3>{video ? "课程视频文件" : "从课程资料上传"}</h3>
          {!video && (
            <div className="flow">
              <Select
                style={{ minWidth: 170 }}
                allowClear
                placeholder="全部课程"
                options={[...new Set(all("f").map((f) => f.course))].map(
                  (value) => ({ value, label: value }),
                )}
                onChange={filter}
              />
              <Input
                className="grow"
                allowClear
                placeholder="搜索文件名"
                onChange={(e) => search(e.target.value)}
              />
            </div>
          )}
          <div id={video ? "videos" : "panFiles"}>
            {files.map((f) => (
              <div key={f.id} className="line row">
                <span>
                  <strong>{f.name}</strong>
                  <small>
                    {f.course}{" "}
                    {f.size ? (f.size / 1048576).toFixed(2) + " MB" : ""}
                  </small>
                </span>
                <div className="flow">
                  <Button onClick={() => previewFile(f.id)}>
                    {video ? "播放" : "预览"}
                  </Button>
                  {!video && (
                    <Button onClick={() => openCloud(f.id)}>
                      上传到交大云盘
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {!files.length && <Empty description="没有匹配的课程资料" />}
          </div>
        </section>
      )}
    </div>
  );
}
export function School({ site, upload }) {
  const video = site === "video";
  const [folder, change] = useState(""),
    [label, title] = useState(""),
    [rows, set] = useState(),
    [note, msg] = useState(""),
    [login, retry] = useState(false),
    [repair, fix] = useState(false),
    [ids, check] = useState([]),
    [types, pick] = useState(["字幕", "课件"]),
    [busy, wait] = useState(false),
    [op, start] = useState({ name: "status" });
  const call = (op, extra = {}, signal) =>
    api("school", { site, op, folder, ...extra }, signal);
  useEffect(() => {
    const c = new AbortController();
    let timer;
    async function load(action) {
      try {
        const r = await call(action, {}, c.signal);
        if (r.status === "正在打开登录窗口" || r.status === "正在登录") {
          msg(
            r.status === "正在登录"
              ? "请在新窗口完成学校登录。"
              : "正在打开登录窗口…",
          );
          timer = setTimeout(() => load("status"), 1200);
          return;
        }
        if (r.status !== "已连接") {
          fix(!!r.repair);
          msg(
            r.status === "未连接"
              ? "请使用学校账号登录，会话保留到退出服务。"
              : r.status,
          );
          retry(true);
          return;
        }
        msg("正在读取目录…");
        const result = await call("list", {}, c.signal);
        set(result.rows);
        msg("");
      } catch (e) {
        if (!c.signal.aborted) {
          msg(e.message);
          retry(true);
        }
      }
    }
    set(null);
    check([]);
    retry(false);
    fix(false);
    msg(op.name === "login" ? "正在打开登录窗口…" : "正在连接…");
    load(op.name);
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [site, folder, op]);
  function go(path, name = "") {
    change(path);
    title(name);
    start({ name: "status" });
  }
  async function save() {
    if (
      upload &&
      !confirm("上传到个人空间 /" + folder + "？同名文件自动重命名。")
    )
      return;
    if (
      video &&
      types.includes("录像") &&
      !confirm("下载 " + ids.length + " 节课的全部机位？请确认磁盘空间充足。")
    )
      return;
    wait(true);
    try {
      if (video) {
        await call("batch", { ids, types });
        modal("jobs");
      } else {
        await call("upload", { id: upload, confirm: true });
        tell("已上传到交大云盘");
        modal("school", { site });
        start({ name: "status" });
      }
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <h2>{video ? "录播资料库" : "我的云盘"}</h2>
      {note && !repair && <p role="status">{note}</p>}
      {repair && <Runtime resume={() => start({ name: "login" })} />}
      {login && !repair && (
        <Button onClick={() => start({ name: "login" })}>
          登录{video ? "录播空间" : "交大云盘"}
        </Button>
      )}
      {rows && (
        <>
          <div className="row">
            <strong>
              {label || folder || "全部"} · {rows.length} 项
            </strong>
            <Button
              id="schoolBack"
              onClick={async () => {
                if (!folder) await call("logout");
                go(video ? "" : folder.split("/").slice(0, -1).join("/"));
              }}
            >
              {folder ? "上一级" : "断开连接"}
            </Button>
          </div>
          {!video &&
            folder &&
            ["个人空间", ...folder.split("/")].map((p, i) => (
              <Button
                type="link"
                key={i}
                onClick={() => go(folder.split("/").slice(0, i).join("/"))}
              >
                {p}
              </Button>
            ))}
          {upload && (
            <p>
              {items[upload]?.name}{" "}
              <Button type="primary" loading={busy} onClick={save}>
                上传到当前目录
              </Button>
            </p>
          )}
          {video && folder && (
            <>
              <p>录像包含全部机位，可能占用数 GB。</p>
              <div className="flow">
                <Checkbox
                  id="allLessons"
                  checked={!!ids.length && ids.length === rows.length}
                  onChange={(e) =>
                    check(
                      e.target.checked
                        ? rows.filter((x) => !x.folder).map((x) => x.id)
                        : [],
                    )
                  }
                >
                  全选
                </Checkbox>
                <Checkbox.Group
                  options={["字幕", "课件", "录像"]}
                  value={types}
                  onChange={pick}
                />
                <Button
                  type="primary"
                  id="saveLessons"
                  loading={busy}
                  disabled={!types.length || !ids.length}
                  onClick={save}
                >
                  保存所选课次
                </Button>
              </div>
            </>
          )}
          {rows.map((x, i) => (
            <div key={x.id} className="line">
              {x.folder ? (
                <Button
                  type="text"
                  icon={<Folder size={16} />}
                  data-dir={i}
                  onClick={() => go(x.id, x.name)}
                >
                  {x.name} ›
                </Button>
              ) : video ? (
                <Checkbox
                  checked={ids.includes(x.id)}
                  onChange={(e) =>
                    check(
                      e.target.checked
                        ? [...ids, x.id]
                        : ids.filter((v) => v !== x.id),
                    )
                  }
                >
                  {x.name}
                </Checkbox>
              ) : (
                x.name
              )}
            </div>
          ))}
          {!rows.length && "这里暂时没有内容"}
        </>
      )}
    </>
  );
}
export function Downloads() {
  const [jobs, set] = useState([]);
  useEffect(() => {
    const c = new AbortController();
    let timer;
    async function load() {
      try {
        const r = await api("school", { site: "video", op: "jobs" }, c.signal);
        set(r.jobs);
        if (r.jobs.some((j) => ["排队中", "下载中"].includes(j.state)))
          timer = setTimeout(load, 1000);
      } catch (e) {
        if (!c.signal.aborted) tell(e.message);
      }
    }
    load();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, []);
  return (
    <div id="schoolJobs">
      <h2>录播下载</h2>
      <p>保存在下载目录的「课程录屏」文件夹。关闭此面板不影响下载。</p>
      {jobs.map((j, i) => (
        <div className="line" key={i}>
          {j.name} · {j.kind} · {j.state} {j.progress}
        </div>
      ))}
      {!jobs.length && "暂无下载任务"}
    </div>
  );
}
