import type { Snapshot } from "../types/canvas";
import type { Outputs } from "../api/endpoints";
import { confirmAction } from "./confirmAction";
import {
  portable,
  combine,
  validateConversations,
  conversationChanges,
} from "./portable";
import { Button, Alert, Popconfirm, Select, Switch, Upload } from "antd";
import { useEffect, useState } from "react";
import { api } from "../api/endpoints";
import { bytes } from "./CloudDirectory";
import { tell } from "./workspace";

function download(name: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export default function LocalData({ data }: { data: Snapshot }) {
  const prefix = "canvas.chat.v1." + data.profile + ".";
  const [withChat, includeChat] = useState(false);
  const [stats, set] = useState<Outputs["cache"]>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function request(payload: Record<string, unknown>) {
    wait(true);
    fail("");
    try {
      set(await api("cache", { profile: data.profile, ...payload }));
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    request({});
  }, [data.profile]);
  const [policy, choose] = useState("合并");
  async function cloud(op: string, bundle?: unknown) {
    const { space } = await api("school", { site: "pan", op: "status" });
    if (!space) throw Error("请先在校园服务连接交大云盘");
    return api("progressCloud", {
      profile: data.profile,
      confirm: true,
      space,
      op,
      bundle,
    });
  }
  async function backup(toCloud = false) {
    wait(true);
    fail("");
    try {
      const prefs: Record<string, unknown> = {};
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(prefix)) continue;
        const name = k.slice(prefix.length);
        let value;
        try {
          value = JSON.parse(localStorage.getItem(k) ?? "null");
        } catch {
          continue;
        }
        if (portable(name, value)) prefs[name] = value;
      }
      const { notes } = await api("migrateNotes", {
        op: "export",
        profile: data.profile,
      });
      const bundle: Record<string, unknown> = {
        format: "zhike-progress-2",
        profile: data.profile,
        prefs,
        notes,
      };
      if (!toCloud && withChat) {
        bundle.chat = {
          current: localStorage.getItem(prefix.slice(0, -1)),
          title: JSON.parse(
            localStorage.getItem(prefix + "activeTitle") ?? '""',
          ),
          sessions: JSON.parse(
            localStorage.getItem(prefix + "sessions") ?? "[]",
          ),
        };
        if (!validateConversations(bundle.chat))
          throw Error("对话记录不完整，请先检查本地记录");
      }
      if (new Blob([JSON.stringify(bundle)]).size > 40 * 1024 ** 2)
        throw Error("学习记录超过 40 MB，请单独迁移笔记目录");
      if (toCloud) {
        if (
          !(await confirmAction(
            "将学习记录、批注和笔记备份到交大云盘的「知课学习记录」文件夹？旧备份会保留。",
          ))
        )
          return;
        await cloud("push", bundle);
        tell("学习记录已备份到交大云盘");
      } else download("知课学习记录.json", bundle);
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  async function restore(file?: File) {
    wait(true);
    fail("");
    try {
      if (file && file.size > 40 * 1024 ** 2) throw Error("文件超过 40 MB");
      const input = file
        ? JSON.parse(await file.text())
        : (await cloud("pull")).bundle;
      if (!["zhike-progress-1", "zhike-progress-2"].includes(input.format))
        throw Error("文件格式不匹配");
      if (input.format === "zhike-progress-2" && input.profile !== data.profile)
        throw Error("请先切换到导出备份的 Canvas 账号");
      const changes: [string, string | null, string][] = [],
        notes = input.notes || {};
      let conflicts = 0;
      if (input.chat) {
        if (!file || input.format !== "zhike-progress-2")
          throw Error("仅接受本账号的本地对话备份");
        const chat = conversationChanges(
          prefix,
          input.chat,
          policy,
          localStorage,
        );
        conflicts += chat.filter(([, old]) => old !== null).length;
        changes.push(...chat);
      }
      for (const [k, v] of Object.entries(input.prefs)) {
        if (!portable(k, v)) throw Error("记录有误，请使用知课导出的备份");
        const old = localStorage.getItem(prefix + k);
        if (old !== null) conflicts++;
        if (old !== null && policy === "保留本机") continue;
        const value =
          old !== null && policy === "合并"
            ? combine(k, JSON.parse(old), v)
            : v;
        changes.push([prefix + k, old, JSON.stringify(value)]);
      }
      if (
        !(await confirmAction(
          (input.chat ? "备份含对话。将写入 " : "将写入 ") +
            changes.length +
            " 组学习记录，已有 " +
            conflicts +
            " 组同名记录（" +
            policy +
            "）。另有 " +
            Object.keys(notes).length +
            " 份笔记，原笔记不会被覆盖。继续？",
        ))
      )
        return;
      let n = 0;
      try {
        for (const [k, , value] of changes) {
          localStorage.setItem(k, value);
          n++;
        }
        const result = await api("migrateNotes", {
          op: "import",
          profile: data.profile,
          notes,
          copies: policy !== "保留本机",
          confirm: true,
        });
        tell(
          "已导入 " +
            n +
            " 组记录、" +
            result.imported +
            " 份笔记，跳过 " +
            result.skipped +
            " 份笔记。重新打开知课后生效。",
        );
      } catch (cause) {
        const e = cause instanceof Error ? cause : Error(String(cause));
        for (const [k, old] of changes.slice(0, n).reverse())
          old === null
            ? localStorage.removeItem(k)
            : localStorage.setItem(k, old);
        throw e;
      }
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      fail(e.message);
    } finally {
      wait(false);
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
      {stats && (
        <span>
          已缓存{" "}
          {bytes(Object.values(stats.groups).reduce((n, g) => n + g.size, 0))} ·
          缓存盘可用 {bytes(stats.free)}
        </span>
      )}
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
        包含课程偏好、批注、复习卡、录屏记录、云盘绑定及当前课程的 Markdown
        笔记。请妥善保管备份。合并时保留本机进度，同名笔记另存副本。不会迁移密钥或启用自动归档。
      </small>
      <div className="flow">
        <Switch
          checked={withChat}
          onChange={includeChat}
          aria-label="本地备份包含对话"
        />
        本地导出包含对话（不会上传云盘）
      </div>
      <div className="flow">
        同名记录
        <Select
          aria-label="同名记录"
          value={policy}
          onChange={choose}
          options={["合并", "保留本机", "使用备份"].map((value) => ({
            value,
            label: value,
          }))}
        />
        <Button disabled={busy} onClick={() => backup()}>
          导出学习记录
        </Button>
        <Upload
          disabled={busy}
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
      <div className="flow">
        <Button disabled={busy} onClick={() => backup(true)}>
          备份到交大云盘
        </Button>
        <Button disabled={busy} onClick={() => restore()}>
          从云盘恢复最新记录
        </Button>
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
