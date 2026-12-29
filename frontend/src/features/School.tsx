import type { Outputs, SchoolRow } from "../api/endpoints";
import type { Snapshot } from "../types/canvas";
type SchoolProps = {
  site: "pan" | "video";
  upload?: string;
  courseName?: string;
  courseId?: string;
  target?: { space: string; folder: string; id: string };
};
import { resourceLabel } from "./resourceLabel";
import { confirmAction } from "./confirmAction";
import { PlayLesson, historyList, timeText } from "./CampusPreview";
import { read, write } from "./workspace";
import CloudDirectory, { bytes } from "./CloudDirectory";
import FileTypeIcon from "../components/common/FileTypeIcon";
import { Runtime } from "./Runtime";
import { useRef, useEffect, useState } from "react";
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
  useDialog,
  videoCourse,
  all,
} from "./workspace";
export function UploadChoice({ id }: { id: string }) {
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
function Recording({ cid, name }: { cid: string; name: string }) {
  const [tools, set] = useState<Outputs["videoTools"]>(),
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
export function CampusContent({
  video,
  data,
}: {
  video: boolean;
  data: Snapshot;
}) {
  const [history, reload] = useState(historyList);
  const dialog = useDialog((s) => s.kind);
  useEffect(() => {
    if (video && !dialog) reload(historyList());
  }, [dialog, video]);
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
            ? "按课次观看回放，或批量下载录像、课件和字幕。"
            : "预览文件、批量传输，或为每门课绑定常用目录。"}
        </p>
        <div className="flow">
          <Button
            type="primary"
            onClick={() => modal("school", { site: video ? "video" : "pan" })}
          >
            {video ? "选择课次与下载" : "连接并浏览目录"}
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
      {video && !!history.length && (
        <section className="sheet">
          <h3>最近观看</h3>
          {history.slice(0, 5).map((x) => (
            <div className="row line" key={x.id}>
              <div className="grow">
                <strong>{x.name}</strong>
                <small>
                  {x.time
                    ? timeText(x.time) + " / " + timeText(x.duration)
                    : "已看完"}
                </small>
                <progress value={x.time || x.duration} max={x.duration} />
              </div>
              <PlayLesson lesson={x} onProgress={() => reload(historyList())} />
            </div>
          ))}
        </section>
      )}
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
                <div className="campusSource">
                  <FileTypeIcon name={f.name} />
                  <span>
                    <strong>{f.name}</strong>
                    <small>
                      {resourceLabel(f)}
                      {f.size != null ? " · " + bytes(f.size) : ""}
                    </small>
                  </span>
                </div>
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
export function School({
  site,
  upload,
  courseName,
  courseId,
  target,
}: SchoolProps) {
  const video = site === "video";
  const file =
    (upload ? items[upload] : undefined) ||
    (courseName
      ? Object.values(items).find(
          (x) => x.kind === "f" && x.course === courseName,
        ) || { cid: courseId, course: courseName }
      : undefined);
  const courseKey = file?.course ? String(file.cid || file.course) : undefined;
  const initial = useRef(true);
  const [space, scope] = useState("");
  const [folder, change] = useState(""),
    [label, title] = useState(""),
    [rows, set] = useState<SchoolRow[]>(),
    [note, msg] = useState(""),
    [login, retry] = useState(false),
    [repair, fix] = useState(false),
    [ids, check] = useState<string[]>([]),
    [types, pick] = useState(["字幕", "课件"]),
    [busy, wait] = useState(false),
    [op, start] = useState({ name: "status" });
  const call = (op: string, extra = {}, signal?: AbortSignal) =>
    api("school", { site, op, folder, ...extra }, signal);
  useEffect(() => {
    const c = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load(action: string) {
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
        const key = "pan." + r.space;
        if (!video) {
          if (target && target.space !== key)
            throw Error("云盘账号已更换，请重新搜索");
          scope(key);
          if (initial.current) {
            initial.current = false;
            const bound =
              target?.folder ??
              (courseKey &&
                read<Record<string, string>>(key + ".bindings", {})[courseKey]);
            if (bound) {
              go(bound);
              return;
            }
          }
        }
        msg("正在读取目录…");
        const result = await call("list", {}, c.signal);
        if (c.signal.aborted) return;
        if (!video && folder)
          write(
            key + ".recent",
            [
              folder,
              ...read(key + ".recent").filter((x) => x !== folder),
            ].slice(0, 8),
          );
        if (video && courseName && initial.current && !folder) {
          initial.current = false;
          const matches = result.rows.filter(
            (x) => x.folder && x.name.trim() === courseName.trim(),
          );
          if (matches.length === 1) {
            go(matches[0].id, matches[0].name);
            return;
          }
        }
        set(result.rows);
        msg("");
      } catch (cause) {
        const e = cause instanceof Error ? cause : Error(String(cause));
        if (!c.signal.aborted) {
          msg(e.message);
          retry(true);
        }
      }
    }
    set(undefined);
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
  function go(path: string, name = "") {
    change(path);
    title(name);
    start({ name: "status" });
  }
  async function save() {
    if (
      upload &&
      !(await confirmAction(
        "上传到个人空间 /" + folder + "？同名文件自动重命名。",
      ))
    )
      return;
    if (
      video &&
      types.includes("录像") &&
      !(await confirmAction(
        "下载 " + ids.length + " 节课的全部机位？请确认磁盘空间充足。",
      ))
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
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      tell(e.message);
    } finally {
      wait(false);
    }
  }
  const lessonName = (name: string) =>
    !label || name.startsWith(label) ? name : label + " · " + name;
  const playlist = (rows || [])
    .filter((r) => !r.folder)
    .map((r) => ({ id: r.id, name: lessonName(r.name) }));
  const dateOf = (r: { name: string }) =>
    r.name.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/)?.[0];
  if (playlist.every(dateOf))
    playlist.sort((a, b) => dateOf(a)!.localeCompare(dateOf(b)!));
  if (!video && rows)
    return (
      <CloudDirectory
        initialId={target?.id}
        rows={rows}
        update={set}
        space={space}
        courseKey={courseKey}
        courseName={courseName}
        folder={folder}
        go={go}
        logout={async () => {
          try {
            await call("logout");
            go("");
          } catch (cause) {
            const e = cause instanceof Error ? cause : Error(String(cause));
            tell(e.message);
          }
        }}
        uploadName={upload ? items[upload]?.name || "已生成的压缩包" : null}
        busy={busy}
        save={save}
      />
    );
  return (
    <>
      <h2>{video ? "录播资料库" : "我的云盘"}</h2>
      {note && !repair && <p role="status">{note}</p>}
      {repair && <Runtime resume={() => start({ name: "login" })} />}
      {!video && folder && login && (
        <Button onClick={() => go("")}>返回个人空间</Button>
      )}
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
                go("");
              }}
            >
              {folder ? "上一级" : "断开连接"}
            </Button>
          </div>
          {folder && (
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
            <div key={x.id} className="line lessonRow">
              {x.folder ? (
                <Button
                  type="text"
                  icon={<Folder size={16} />}
                  data-dir={i}
                  onClick={() => go(x.id, x.name)}
                >
                  {x.name} ›
                </Button>
              ) : (
                <div className="row">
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
                  <PlayLesson
                    playlist={playlist}
                    lesson={{ ...x, name: lessonName(x.name) }}
                  />
                </div>
              )}
            </div>
          ))}
          {!rows.length && "这里暂时没有内容"}
        </>
      )}
    </>
  );
}
