import type { Material } from "../types/canvas";
import type { SchoolRow } from "../api/endpoints";
import { useRef, useState, useEffect } from "react";
import {
  InputNumber,
  Dropdown,
  Alert,
  Button,
  Checkbox,
  Modal,
  Select,
  Segmented,
} from "antd";
import { api } from "../api/endpoints";
import { read, write, modal, tell } from "./workspace";
import { useAppStore } from "../stores/useAppStore";
import { refresh } from "../stores/useTransferStore";
import { ArchiveEstimate } from "./ArchiveEstimate";
import { archiveCourse } from "./Archive";

export default function CourseBackup({ course = "" }) {
  const data = useAppStore((s) => s.snapshot);
  const [target, set] = useState(""),
    [term, choose] = useState(""),
    [ids, pick] = useState<string[]>([]),
    [space, connect] = useState(""),
    [parent, move] = useState(""),
    [dirs, list] = useState<SchoolRow[]>([]),
    [busy, run] = useState(false),
    [error, fail] = useState(""),
    [auto, enable] = useState(false),
    [scan, rescan] = useState(false);
  const [limit, quota] = useState(1024);
  const [enabled, keep] = useState(true);
  const [capacity, setCapacity] = useState<number>();
  const stop = useRef(false);
  const [status, report] = useState("");
  const offline = target === "离线资料包";
  const groups = new Map<
    string,
    { name: string; key: string; term: string; files: Material[] }
  >();
  for (const x of Object.values(data?.items ?? {})) {
    if (x.kind !== "f" || (course && x.course !== course)) continue;
    const key = String(x.cid || x.course);
    if (!groups.has(key))
      groups.set(key, {
        key,
        name: x.course,
        term: data?.terms?.[key] || "未提供学期",
        files: [],
      });
    groups.get(key)?.files.push(x);
  }
  const rows = [...groups.values()],
    terms = [...new Set(rows.map((r) => r.term))];
  const visible = rows.filter((r) => !term || term === r.term),
    selected = visible.filter((r) => ids.includes(r.key)),
    blocked = selected.flatMap((r) => r.files.filter((x) => x.unavailable)),
    chosen = selected
      .map((r) => ({ ...r, files: r.files.filter((x) => !x.unavailable) }))
      .filter((r) => r.files.length),
    files = chosen.flatMap((r) => r.files);
  const cloud = target === "交大云盘",
    scope = "pan." + space;
  const bindings: Record<string, string> = space
    ? read<Record<string, string>>(scope + ".bindings", {})
    : {};
  function start(dest: string) {
    const t = terms.length === 1 ? terms[0] : "";
    choose(t);
    quota(data?.offlineCourses?.[rows[0]?.key] || 1024);
    keep(true);
    setCapacity(undefined);
    pick(rows.filter((r) => !t || t === r.term).map((r) => r.key));
    report("");
    set(dest);
    fail("");
    enable(false);
    rescan(false);
    connect("");
    list([]);
  }
  useEffect(() => {
    if (!cloud) return;
    const c = new AbortController();
    api("school", { site: "pan", op: "status" }, c.signal)
      .then((r) => {
        if (!r.space) throw Error("请先连接交大云盘");
        move(read("pan." + r.space + ".backupRoot", ""));
        connect(r.space);
        void api("school", { site: "pan", op: "capacity" }, c.signal)
          .then((v) => {
            if (!c.signal.aborted && v.total != null && v.used != null)
              setCapacity(v.total - v.used);
          })
          .catch(() => {});
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [cloud]);
  useEffect(() => {
    if (!space || !cloud) return;
    const c = new AbortController();
    list([]);
    fail("");
    api("school", { site: "pan", op: "list", folder: parent }, c.signal)
      .then((r) => list(r.rows.filter((x) => x.folder)))
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [space, parent, cloud]);
  async function submit() {
    if (!data) return;
    run(true);
    fail("");
    const check = () => {
      if (useAppStore.getState().snapshot?.profile !== data.profile)
        throw Error("账号已切换，请重新选择");
    };
    try {
      check();
      if (target === "离线同步") {
        const courses = chosen.map((x) => x.key);
        const stats = await api("offlineCourses", {
          op: "set",
          profile: data.profile,
          confirm: true,
          courses,
          limit: enabled ? limit : 0,
        });
        check();
        const skipped = courses.reduce(
          (n, k) => n + (stats[k]?.skipped || 0),
          0,
        );
        set("");
        tell(
          !enabled
            ? "已关闭自动缓存，已下载的文件仍保留"
            : skipped
              ? "已保存，" + skipped + " 份超出限额或大小未知，请手动下载"
              : "已启用离线同步",
        );
        await refresh();
        return;
      }
      if (offline) {
        stop.current = false;
        const ready = [],
          failed = [];
        for (const x of files) {
          if (stop.current) {
            report("已停止，准备好的原件已保留。");
            return;
          }
          check();
          report(
            "准备原件 " +
              (ready.length + failed.length + 1) +
              " / " +
              files.length,
          );
          try {
            await api("prefetch", {
              profile: data.profile,
              id: x.id,
              rev: x.rev,
            });
            ready.push(x.id);
          } catch (cause) {
            const e = cause instanceof Error ? cause : Error(String(cause));
            failed.push(x.name + "：" + e.message);
          }
        }
        if (stop.current) {
          report("已停止");
          return;
        }
        if (!ready.length) throw Error(failed.join("；"));
        check();
        report("正在生成离线目录…");
        const r = await api("offlineExport", {
          ids: ready,
          confirm: true,
          profile: data.profile,
        });
        report("已导出 " + r.count + " 份资料。打开 " + r.path);
        if (failed.length)
          fail(failed.length + " 份未导出：" + failed.join("；"));
        return;
      }
      if (!cloud) {
        await api("queue", {
          ids: files.map((x) => x.id),
          semester: true,
          profile: data.profile,
        });
        await refresh();
      } else {
        write(scope + ".backupRoot", parent);
        for (const row of chosen) {
          check();
          const folder =
            bindings[row.key] ??
            (
              await api("school", {
                site: "pan",
                op: "courseDirectory",
                course: row.key,
                id: row.files[0].id,
                expectedProfile: data.profile,
                expectedSpace: space,
                folder: parent,
                confirm: true,
              })
            ).folder;
          check();
          await archiveCourse(scope, row.key, folder, row.files, auto, scan);
        }
      }
      set("");
      useAppStore.setState({ drawer: "transfers" });
      tell(
        cloud
          ? "已检查归档记录，未保存的资料将依次上传"
          : "已加入下载队列，相同内容会自动跳过",
      );
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      report("");
      fail(e.message);
    } finally {
      run(false);
    }
  }
  const total = files.reduce((n, x) => n + (x.size || 0), 0);
  return (
    <>
      {course ? (
        <Dropdown
          trigger={["click"]}
          disabled={!rows.length}
          menu={{
            items: [
              { key: "本机", label: "下载全部资料" },
              { key: "交大云盘", label: "保存到交大云盘" },
              { key: "离线同步", label: "设置离线同步" },
              { key: "离线资料包", label: "生成离线资料包" },
            ],
            onClick: ({ key }) => start(key),
          }}
        >
          <Button disabled={!rows.length}>备份课程 ▾</Button>
        </Dropdown>
      ) : (
        <Button disabled={!rows.length} onClick={() => start("本机")}>
          批量备份
        </Button>
      )}
      <Modal
        title={course || "按学期备份课程"}
        open={!!target}
        confirmLoading={busy}
        cancelText={busy && offline ? "停止" : "关闭"}
        onCancel={() => (busy ? (stop.current = true) : set(""))}
        onOk={submit}
        okText={
          target === "离线同步"
            ? "保存设置"
            : offline
              ? "准备离线资料"
              : cloud
                ? "确认归档"
                : "开始下载"
        }
        okButtonProps={{ disabled: !files.length || (cloud && !space) }}
      >
        <fieldset
          disabled={busy}
          style={{
            margin: 0,
            padding: 0,
            border: 0,
            minWidth: 0,
            pointerEvents: busy ? "none" : "auto",
          }}
        >
          <div className="flow">
            <Segmented
              options={["本机", "交大云盘", "离线资料包", "离线同步"]}
              value={target}
              onChange={(v) => {
                report("");
                set(v);
                fail("");
              }}
            />
            {!course && terms.length > 1 && (
              <Select
                aria-label="学期"
                value={term}
                options={["", ...terms].map((value) => ({
                  value,
                  label: value || "所有学期",
                }))}
                onChange={(v) => {
                  choose(v);
                  pick(
                    rows.filter((r) => !v || v === r.term).map((r) => r.key),
                  );
                }}
              />
            )}
          </div>
          {!course && (
            <>
              <Checkbox
                style={{ marginBlock: 12 }}
                checked={selected.length === visible.length}
                indeterminate={
                  !!selected.length && selected.length < visible.length
                }
                onChange={(e) =>
                  pick(e.target.checked ? visible.map((r) => r.key) : [])
                }
              >
                全选{term || "全部学期"}课程
              </Checkbox>
              <div style={{ maxHeight: "32vh", overflow: "auto" }}>
                {visible.map((r) => (
                  <div
                    key={r.key}
                    style={{
                      paddingBlock: 7,
                      borderTop: "1px solid var(--border-subtle)",
                    }}
                  >
                    <Checkbox
                      checked={ids.includes(r.key)}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...ids, r.key]
                            : ids.filter((i) => i !== r.key),
                        )
                      }
                    >
                      {r.name} · {r.files.length} 份
                    </Checkbox>
                  </div>
                ))}
              </div>
            </>
          )}
          <p>
            {chosen.length} 门课 · {files.length} 份资料{" "}
            {total > 0 &&
              " · " +
                (total / 1048576).toFixed(1) +
                " MB" +
                (files.some((x) => !x.size) ? "（部分大小未知）" : "")}
          </p>
          {blocked.length > 0 && (
            <details>
              <summary>Canvas 暂未开放 {blocked.length} 份下载，已跳过</summary>
              {blocked.map((x) => (
                <div key={x.id}>
                  {x.course} · {x.name}
                </div>
              ))}
            </details>
          )}
          {target === "离线同步" ? (
            <>
              <Checkbox
                checked={enabled}
                onChange={(e) => keep(e.target.checked)}
              >
                在本机缓存所选课程，以后同步时自动获取新版本
              </Checkbox>
              {enabled && (
                <p>
                  每门课限额{" "}
                  <InputNumber
                    aria-label="每门课缓存限额"
                    min={1}
                    max={102400}
                    precision={0}
                    value={limit}
                    onChange={(v) => quota(v || 1024)}
                  />{" "}
                  MB
                </p>
              )}
              <small>
                仅缓存课程原件，不额外导出副本。关闭后保留已缓存的资料。断网启动需在设置中开启课程快照。
              </small>
            </>
          ) : cloud && space ? (
            <>
              <div className="flow">
                <Button
                  disabled={!parent}
                  onClick={() => move(parent.split("/").slice(0, -1).join("/"))}
                >
                  上一级
                </Button>
                <Select
                  style={{ flex: 1, minWidth: 140 }}
                  showSearch
                  optionFilterProp="label"
                  aria-label="选择云盘父目录"
                  value={null}
                  placeholder="进入其他文件夹"
                  options={dirs.map((x) => ({ label: x.name, value: x.id }))}
                  onChange={move}
                />
              </div>
              <p style={{ overflowWrap: "anywhere" }}>
                个人空间 / {parent && parent + " / "}
                {term === "未提供学期" ? "" : (term || "各学期") + " / "}
                {course || "课程名"}
              </p>
              {chosen
                .filter((r) => bindings[r.key] != null)
                .map((r) => (
                  <div key={r.key}>
                    <small>
                      {r.name} 沿用已绑定目录：/{bindings[r.key]}
                    </small>
                  </div>
                ))}
              <ArchiveEstimate
                space={scope}
                bindings={bindings}
                files={files}
                free={capacity}
                scan={scan}
              />
              <p>
                自动建目录并保留课件原有层级。只上传有权保存的资料，不覆盖同名文件。
              </p>
              <div>
                <Checkbox
                  checked={auto}
                  onChange={(e) => enable(e.target.checked)}
                >
                  以后自动归档这些课程的新增和更新
                </Checkbox>
              </div>
              <Checkbox
                checked={scan}
                onChange={(e) => rescan(e.target.checked)}
              >
                重新核对云端文件（换设备或移动文件后使用）
              </Checkbox>
            </>
          ) : offline ? (
            <>
              <p>
                缓存原件，并在下载目录另存一份带 index.html
                的资料包，含关联笔记、作业、公告与成绩。请勿公开分享。断网启动请在设置中开启课程快照。
              </p>
              {status && (
                <Alert message={status} style={{ overflowWrap: "anywhere" }} />
              )}
            </>
          ) : !cloud ? (
            <p>
              保存到本机下载目录，按学期和课程整理。相同内容自动跳过，不覆盖已有文件。
            </p>
          ) : (
            !error && <p>正在检查登录状态…</p>
          )}
          {error && (
            <Alert
              type="warning"
              message={error}
              action={
                cloud && !space ? (
                  <Button
                    onClick={() => {
                      set("");
                      modal("school", { site: "pan" });
                    }}
                  >
                    连接云盘
                  </Button>
                ) : null
              }
            />
          )}
        </fieldset>
      </Modal>
    </>
  );
}
