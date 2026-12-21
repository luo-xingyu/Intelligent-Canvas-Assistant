import { useState, useEffect } from "react";
import { Alert, Button, Checkbox, Modal, Select, Segmented } from "antd";
import { api } from "../api/endpoints";
import { read, write, modal, tell } from "./workspace";
import { useAppStore } from "../stores/useAppStore";
import { refresh, useTransferStore } from "../stores/useTransferStore";
import { archiveCourse } from "./Archive";

export default function CourseBackup({ course = "" }) {
  const data = useAppStore((s) => s.snapshot);
  const [target, set] = useState(""),
    [term, choose] = useState(""),
    [ids, pick] = useState([]),
    [space, connect] = useState(""),
    [parent, move] = useState(""),
    [dirs, list] = useState([]),
    [busy, run] = useState(false),
    [error, fail] = useState(""),
    [auto, enable] = useState(false),
    [scan, rescan] = useState(false);
  const groups = new Map();
  for (const x of Object.values(data.items)) {
    if (x.kind !== "f" || (course && x.course !== course)) continue;
    const key = String(x.cid || x.course);
    if (!groups.has(key))
      groups.set(key, {
        key,
        name: x.course,
        term: data.terms?.[key] || "未提供学期",
        files: [],
      });
    groups.get(key).files.push(x);
  }
  const rows = [...groups.values()],
    terms = [...new Set(rows.map((r) => r.term))];
  const visible = rows.filter((r) => !term || term === r.term),
    chosen = visible.filter((r) => ids.includes(r.key)),
    files = chosen.flatMap((r) => r.files);
  const cloud = target === "交大云盘",
    scope = "pan." + space;
  const bindings = space ? read(scope + ".bindings", {}) : {};
  function start(dest) {
    const t = terms.length === 1 ? terms[0] : "";
    choose(t);
    pick(rows.filter((r) => !t || t === r.term).map((r) => r.key));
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
    run(true);
    fail("");
    const check = () => {
      if (useAppStore.getState().snapshot.profile !== data.profile)
        throw Error("账号已切换，请重新选择");
    };
    try {
      check();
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
          archiveCourse(scope, row.key, folder, row.files, auto, scan);
        }
      }
      set("");
      useTransferStore.setState({ open: true });
      tell(
        cloud
          ? "已检查归档记录，未保存的资料将依次上传"
          : "已加入下载队列，相同内容会自动跳过",
      );
    } catch (e) {
      fail(e.message);
    } finally {
      run(false);
    }
  }
  const total = files.reduce((n, x) => n + (x.size || 0), 0);
  return (
    <>
      {course ? (
        <>
          <Button disabled={!rows.length} onClick={() => start("本机")}>
            下载全部资料
          </Button>
          <Button disabled={!rows.length} onClick={() => start("交大云盘")}>
            保存到交大云盘
          </Button>
        </>
      ) : (
        <Button disabled={!rows.length} onClick={() => start("本机")}>
          批量备份
        </Button>
      )}
      <Modal
        title={course || "按学期备份课程"}
        open={!!target}
        confirmLoading={busy}
        onCancel={() => !busy && set("")}
        onOk={submit}
        okText={cloud ? "确认归档" : "开始下载"}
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
              options={["本机", "交大云盘"]}
              value={target}
              onChange={(v) => {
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
                checked={chosen.length === visible.length}
                indeterminate={
                  !!chosen.length && chosen.length < visible.length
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
          {cloud && space ? (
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
                个人空间 / {parent && parent + " / "}{term === "未提供学期" ? "" : (term || "各学期") + " / "}{course || "课程名"}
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
