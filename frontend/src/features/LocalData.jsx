import { Button, Alert, Popconfirm, Switch, Upload } from "antd";
import { useEffect, useState } from "react";
import { api } from "../api/endpoints";
import { bytes } from "./CloudDirectory";
import { tell } from "./workspace";

function download(name, value) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export default function LocalData({ data }) {
  const prefix = "canvas.chat.v1." + data.profile + ".";
  const [stats, set] = useState(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function request(payload) {
    wait(true);
    fail("");
    try {
      set(await api("cache", { profile: data.profile, ...payload }));
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    request({});
  }, [data.profile]);
  function backup() {
    const prefs = {};
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(prefix)) continue;
      const name = k.slice(prefix.length);
      if (
        /^(openTabs|recent|lecture\.history|lecture\.\d+\.notes|[\w-]+\.(bookmarks|readingPage|notes|noteDraft)|review\.progress\..+|pan\.[\w-]+\.bindings)$/.test(
          name,
        )
      )
        prefs[name] = JSON.parse(localStorage.getItem(k));
    }
    download("知课学习记录.json", { format: "zhike-progress-1", prefs });
  }
  async function restore(file) {
    try {
      if (file.size > 20 * 1024 ** 2) throw Error("文件过大");
      const input = JSON.parse(await file.text());
      if (input.format !== "zhike-progress-1") throw Error("文件格式不匹配");
      const rows = Object.entries(input.prefs);
      for (const [k, v] of rows) {
        const valid = /^(openTabs|recent|review\.progress\..+)$/.test(k)
          ? Array.isArray(v) && v.every((x) => typeof x === "string")
          : k === "lecture.history"
            ? Array.isArray(v) &&
              v.every(
                (x) =>
                  typeof x.name === "string" &&
                  /^\d+$/.test(x.id) &&
                  Number.isFinite(x.time) &&
                  Number.isFinite(x.duration),
              )
            : /^(lecture\.\d+|[\w-]+)\.notes$/.test(k)
              ? Array.isArray(v) &&
                v.every(
                  (x) =>
                    Array.isArray(x) &&
                    Number.isFinite(x[0]) &&
                    typeof x[1] === "string",
                )
              : /^[\w-]+\.bookmarks$/.test(k)
                ? Array.isArray(v) && v.every(Number.isInteger)
                : /^[\w-]+\.readingPage$/.test(k)
                  ? Number.isInteger(v) && v > 0
                  : /^[\w-]+\.noteDraft$/.test(k)
                    ? typeof v === "string"
                    : /^pan\.[\w-]+\.bindings$/.test(k) &&
                      v &&
                      typeof v === "object" &&
                      !Array.isArray(v) &&
                      Object.values(v).every((x) => typeof x === "string");
        if (!valid) throw Error("记录有误，请使用知课导出的备份");
      }
      const missing = rows.filter(
        ([k]) => localStorage.getItem(prefix + k) === null,
      );
      if (
        !confirm(
          "导入 " +
            missing.length +
            " 组记录，跳过 " +
            (rows.length - missing.length) +
            " 组本机已有记录？",
        )
      )
        return;
      for (const [k, v] of missing)
        localStorage.setItem(prefix + k, JSON.stringify(v));
      tell("已导入 " + missing.length + " 组记录，重新打开知课后生效");
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <div className="stack">
      <h2>本机数据</h2>
      {error && <Alert type="warning" message={error} />}
      {data.live && (
        <div className="preference">
          <span>
            断网时打开上次的课程快照<small>仅在个人电脑上开启</small>
          </span>
          <Switch
            checked={!!stats?.offline}
            disabled={!stats || busy}
            onChange={(enabled) => request({ op: "offline", enabled })}
          />
        </div>
      )}
      <h3>课程原件缓存</h3>
      <small>清理后需联网重新获取原件。保留正文索引、已下载文件和笔记。</small>
      {stats && !Object.keys(stats.groups).length && (
        <small>没有已缓存的原件</small>
      )}
      {Object.entries(stats?.groups || {}).map(([course, g]) => (
        <div className="resource" key={course}>
          <span>
            {course}
            <small>
              {g.count} 个文件 · {bytes(g.size)}
            </small>
          </span>
          {data.live && !data.offline && (
            <Popconfirm
              title={"清理「" + course + "」原件缓存？"}
              onConfirm={() => request({ op: "clear", course, confirm: true })}
            >
              <Button disabled={busy}>清理</Button>
            </Popconfirm>
          )}
        </div>
      ))}
      <h3>迁移学习记录</h3>
      <small>
        包含阅读位置、录屏进度、书签、时间点笔记和云盘绑定。Markdown
        笔记请单独复制笔记目录。导入不会启用自动归档。
      </small>
      <div className="flow">
        <Button onClick={backup}>导出学习记录</Button>
        <Upload
          accept=".json"
          showUploadList={false}
          beforeUpload={(file) => {
            restore(file);
            return false;
          }}
        >
          <Button>导入学习记录</Button>
        </Upload>
      </div>
      <Button
        onClick={() =>
          download("知课诊断.json", {
            version: data.version,
            platform: navigator.platform,
            online: navigator.onLine,
            offline: !!data.offline,
            canvas: data.live,
            rag: data.rag,
            courses: Object.keys(data.courses).length,
            items: Object.keys(data.items).length,
            cacheBytes: Object.values(stats?.groups || {}).reduce(
              (n, g) => n + g.size,
              0,
            ),
          })
        }
      >
        导出脱敏诊断报告
      </Button>
    </div>
  );
}
