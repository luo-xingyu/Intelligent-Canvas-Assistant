import { confirmAction } from "./confirmAction";
import Organize from "./Organize";
import { Dropdown } from "antd";
import { Ellipsis, Star } from "lucide-react";
import { ArchiveSettings, unbind } from "./Archive";
import { pan, Thumb, CloudPreview } from "./CampusPreview";
import { read, write } from "./workspace";
import { transferBatch } from "./CloudTransfers";
import { useRef, useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Alert,
  Progress,
  Input,
  Empty,
  Popconfirm,
  Select,
  Tooltip,
} from "antd";
import {
  ArrowUp,
  ChevronRight,
  Folder,
  RefreshCw,
  Search,
  Cloud,
  Upload,
  Info,
  LayoutGrid,
  List,
  FolderPlus,
  Download,
  Link2,
} from "lucide-react";
import FileTypeIcon from "../components/common/FileTypeIcon";
import "./cloud.css";

import { useAppStore } from "../stores/useAppStore";
type CloudRow = {
  id: string;
  name: string;
  folder: boolean;
  size?: number | null;
};
type Capacity = { used: number | null; total: number | null };
type Operation = { action: "重命名" | "移动" | "复制"; entries: CloudRow[] };
type Props = {
  rows: CloudRow[];
  initialId?: string;
  update: (rows: CloudRow[]) => void;
  folder: string;
  go: (folder: string) => void;
  logout: () => Promise<void>;
  uploadName?: string | null;
  space: string;
  courseKey?: string;
  courseName?: string;
  busy: boolean;
  save: () => void;
};
export function bytes(size?: number | string | null) {
  if (size == null || size === "" || !Number.isFinite(Number(size))) return "—";
  let n = Number(size),
    unit = 0;
  while (n >= 1024 && unit < 4) {
    n /= 1024;
    unit++;
  }
  return (
    n.toLocaleString("zh-CN", { maximumFractionDigits: unit ? 1 : 0 }) +
    " " +
    ["B", "KB", "MB", "GB", "TB"][unit]
  );
}
const compare = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});
function type(row: CloudRow) {
  if (row.folder) return "文件夹";
  return row.name.match(/\.([a-z0-9]{1,10})$/i)?.[1].toUpperCase() || "文件";
}
export default function CloudDirectory({
  rows,
  initialId,
  update,
  folder,
  go,
  logout,
  uploadName,
  space,
  courseKey,
  courseName,
  busy,
  save,
}: Props) {
  const [operation, setOperation] = useState<Operation | null>(null);
  function organize(next: { action: string; entries: CloudRow[] } | null) {
    if (!next) return setOperation(null);
    const { action, entries } = next;
    if (
      entries.length &&
      (action === "移动" || action === "复制" || action === "重命名")
    )
      setOperation({ action, entries });
  }
  const [query, search] = useState(""),
    [order, sort] = useState("name"),
    [detail, select] = useState<string | null>(null);
  const [grid, layout] = useState(() => read("cloud.grid", false)),
    [chosen, choose] = useState<string[]>([]),
    [preview, open] = useState<CloudRow | null | undefined>(() =>
      rows.find((x) => x.id === initialId && !x.folder),
    ),
    [creating, create] = useState(false),
    [name, rename] = useState(""),
    [result, report] = useState(""),
    [error, fail] = useState(""),
    [working, run] = useState(false),
    [capacity, quota] = useState<Capacity>(),
    [course, pick] = useState(courseKey),
    [links, bind] = useState(() =>
      read<Record<string, string>>(space + ".bindings", {}),
    );
  const input = useRef<HTMLInputElement>(null);
  const items = useAppStore(s => s.snapshot?.items);
  const courses = new Map(
    Object.values(items ?? {})
      .filter((x) => x.kind === "f")
      .map((x) => [String(x.cid || x.course), x.course]),
  );
  if (courseName && courseKey) courses.set(courseKey, courseName);
  const [stars, favorite] = useState(() =>
    read<string[]>(space + ".stars", []),
  );
  const recent = [
    ...new Set([...stars, ...read<string[]>(space + ".recent", [])]),
  ];
  busy = busy || working;
  useEffect(() => {
    const c = new AbortController();
    pan("capacity", {}, c.signal)
      .then((value) => quota(value as Capacity))
      .catch(() => {});
    return () => c.abort();
  }, []);
  async function link() {
    if (!course) return;
    const next = { ...links };
    if (next[course] === folder) delete next[course];
    else next[course] = folder;
    run(true);
    try {
      await unbind(space, course);
    } catch (e) {
      fail(e instanceof Error ? e.message : "无法更新课程绑定");
      return;
    } finally {
      run(false);
    }
    write(space + ".bindings", next);
    bind(next);
    report(
      next[course] === folder ? "已将当前目录设为课程上传位置" : "已解除绑定",
    );
  }
  async function mkdir() {
    run(true);
    fail("");
    try {
      const r = await pan("mkdir", { name, folder, confirm: true });
      if (typeof r.path !== "string") throw Error("未获取到目录，请刷新");
      go(r.path);
    } catch (e) {
      fail(e instanceof Error ? e.message : "新建目录失败");
    } finally {
      run(false);
    }
  }
  async function transfer(files: (File | CloudRow)[], upload = false) {
    if (!files.length || busy) return;
    if (upload && files.some((f) => (f.size ?? 0) > 2 * 1024 ** 3))
      return fail("单个文件超过 2 GB，请使用官网上传");
    if (
      upload &&
      !(await confirmAction(
        "上传 " +
          files.length +
          " 个文件到个人空间 /" +
          folder +
          "？同名文件会自动重命名。",
      ))
    )
      return;
    run(true);
    fail("");
    report(files.length + " 个任务已加入传输队列，可关闭窗口");
    let results;
    try {
      results = await transferBatch(files, upload, space, folder);
    } catch (e) {
      report("");
      fail(e instanceof Error ? e.message : "传输任务创建失败");
      return;
    } finally {
      run(false);
    }
    const failed = results.filter((r) => r.error).map((r) => r.error);
    const dest = results.find((r) => r.dest)?.dest;
    choose([]);
    fail(failed.join("；"));
    report(
      (upload ? "已上传 " : "已下载 ") +
        (files.length - failed.length) +
        " 个文件" +
        (dest ? " · " + dest : ""),
    );
    if (upload && failed.length < files.length) {
      try {
        const r = await pan("list", { folder });
        update(r.rows as CloudRow[]);
        quota((await pan("capacity")) as Capacity);
      } catch {
        fail("目录更新失败，请刷新");
      }
    }
  }
  const parts = folder ? folder.split("/") : [];
  const visible = rows
    .filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => {
      if (a.folder !== b.folder) return a.folder ? -1 : 1;
      if (!a.folder && order === "size" && a.size !== b.size)
        return (b.size ?? -1) - (a.size ?? -1);
      return (
        (order === "type" && compare.compare(type(a), type(b))) ||
        compare.compare(a.name, b.name) * (order === "desc" ? -1 : 1)
      );
    });
  const files = visible.filter((r) => !r.folder);
  const count = visible.filter((r) => r.folder).length;
  return (
    <section
      className="cloudBrowser"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!busy && !uploadName && !operation && !preview)
          transfer(Array.from(e.dataTransfer.files), true);
      }}
    >
      {operation && (
        <Organize
          {...operation}
          folder={folder}
          space={space}
          close={(changed) => {
            organize(null);
            if (changed) go(folder);
          }}
          finish={(dir) => {
            organize(null);
            go(dir);
          }}
        />
      )}
      <div className="row">
        <div className="flow">
          <Cloud color="var(--accent)" size={24} />
          <h2>{uploadName ? "选择上传位置" : "交大云盘"}</h2>
        </div>
        <Popconfirm
          title="断开交大云盘连接？"
          description="下次浏览目录需要重新登录。"
          onConfirm={logout}
          okText="断开"
          cancelText="取消"
        >
          <Button disabled={busy} type="text">
            断开连接
          </Button>
        </Popconfirm>
      </div>
      {capacity?.used != null && (
        <div className="capacity">
          已用 {bytes(capacity.used)}
          {capacity.total != null && capacity.total > 0 && (
            <>
              {" "}
              / {bytes(capacity.total)} · 剩余{" "}
              {bytes(Math.max(0, capacity.total - capacity.used))}
              <Progress
                showInfo={false}
                percent={Math.min(100, (100 * capacity.used) / capacity.total)}
              />
            </>
          )}
        </div>
      )}
      {uploadName && (
        <div className="cloudPending">
          <FileTypeIcon name={uploadName} />
          <span>待上传：{uploadName}</span>
        </div>
      )}
      <div className="cloudTools">
        <Input
          allowClear
          prefix={<Search size={16} />}
          placeholder="搜索当前目录"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            choose([]);
            select(null);
          }}
        />
        <Select
          aria-label="排序方式"
          value={order}
          onChange={sort}
          options={["名称升序", "名称降序", "大小降序", "文件类型"].map(
            (label, i) => ({
              label,
              value: ["name", "desc", "size", "type"][i],
            }),
          )}
        />
        <Tooltip title="刷新目录">
          <Button
            disabled={busy}
            aria-label="刷新目录"
            icon={<RefreshCw size={16} />}
            onClick={() => go(folder)}
          />
        </Tooltip>
      </div>
      <div className="flow cloudActions">
        {!uploadName && (
          <>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                transfer(Array.from(e.target.files ?? []), true);
                e.target.value = "";
              }}
            />
            <Button
              type="primary"
              icon={<Upload size={16} />}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              上传文件
            </Button>
          </>
        )}
        <Button
          icon={<FolderPlus size={16} />}
          disabled={busy}
          onClick={() => create(!creating)}
        >
          新建文件夹
        </Button>
        <Select
          placeholder="最近目录"
          value={null}
          disabled={busy || !recent.length}
          style={{ width: 140 }}
          onChange={go}
          options={recent.map((p) => ({
            label: (stars.includes(p) ? "★ " : "") + p,
            value: p,
          }))}
        />
        <Button
          aria-label={grid ? "列表视图" : "网格视图"}
          icon={grid ? <List size={16} /> : <LayoutGrid size={16} />}
          onClick={() => {
            write("cloud.grid", !grid);
            layout(!grid);
          }}
        />
      </div>
      {creating && (
        <div className="flow">
          <Input
            autoFocus
            className="grow"
            placeholder="文件夹名称"
            value={name}
            onChange={(e) => rename(e.target.value)}
            onPressEnter={() => name.trim() && !busy && mkdir()}
          />
          <Button
            type="primary"
            disabled={!name.trim() || busy}
            onClick={mkdir}
          >
            创建并进入
          </Button>
          <Button onClick={() => create(false)}>取消</Button>
        </div>
      )}
      <nav className="cloudPath" aria-label="云盘路径">
        {folder && (
          <Button
            type="text"
            aria-label={stars.includes(folder) ? "取消收藏目录" : "收藏目录"}
            icon={
              <Star
                size={16}
                fill={stars.includes(folder) ? "currentColor" : "none"}
              />
            }
            onClick={() => {
              const next = stars.includes(folder)
                ? stars.filter((s) => s !== folder)
                : [folder, ...stars];
              write(space + ".stars", next);
              favorite(next);
            }}
          />
        )}
        {folder && (
          <Button
            size="small"
            id="schoolBack"
            disabled={busy}
            aria-label="上一级"
            icon={<ArrowUp size={15} />}
            onClick={() => go(parts.slice(0, -1).join("/"))}
          />
        )}
        {["个人空间", ...parts].map((part, i) => (
          <span key={i}>
            {i > 0 && <ChevronRight size={14} />}
            {i === parts.length ? (
              <strong>{part}</strong>
            ) : (
              <button
                disabled={busy}
                onClick={() => go(parts.slice(0, i).join("/"))}
              >
                {part}
              </button>
            )}
          </span>
        ))}
      </nav>
      <div className="flow bindCourse">
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="选择课程绑定当前目录"
          style={{ width: 216 }}
          value={course}
          disabled={!!courseKey || busy}
          onChange={pick}
          options={[...courses].map(([value, label]) => ({ value, label }))}
        />
        {course && (
          <>
            <Button icon={<Link2 size={14} />} onClick={link} disabled={busy}>
              {links[course] === folder
                ? "解除绑定"
                : links[course] != null
                  ? "改绑到这里"
                  : "绑定当前目录"}
            </Button>
            {links[course] === folder && (
              <ArchiveSettings
                key={JSON.stringify([space, course, folder])}
                space={space}
                course={course}
                folder={folder}
              />
            )}
            {links[course] != null && (
              <Button
                type="link"
                disabled={busy}
                onClick={() => go(links[course])}
              >
                默认：/{links[course] || "个人空间"}
              </Button>
            )}
          </>
        )}
      </div>
      {error && (
        <Alert type="error" message={error} closable onClose={() => fail("")} />
      )}
      {result && (
        <div role="status" className="cloudResult">
          {result}
        </div>
      )}
      {preview && (
        <CloudPreview
          row={preview}
          close={() => open(null)}
          download={(files: CloudRow[]) => {
            open(null);
            transfer(files);
          }}
          space={space}
        />
      )}
      <div className={"cloudEntries" + (grid ? " cloudGrid" : "")}>
        {!grid && (
          <div className="cloudRow cloudHeader">
            <span>名称</span>
            <span>类型</span>
            <span>大小</span>
            <span>操作</span>
          </div>
        )}
        {visible.map((r, i) => (
          <div key={r.id} className="cloudItem">
            <div
              className={
                "cloudRow" + (chosen.includes(r.id) ? " selected" : "")
              }
            >
              <div className="cloudName">
                {!r.folder && !uploadName && (
                  <Checkbox
                    aria-label={"选择 " + r.name}
                    checked={chosen.includes(r.id)}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...chosen, r.id]
                          : chosen.filter((v) => v !== r.id),
                      )
                    }
                  />
                )}
                <button
                  className="cloudOpen"
                  title={r.name}
                  data-dir={r.folder ? i : undefined}
                  disabled={busy}
                  onClick={() => (r.folder ? go(r.id) : open(r))}
                >
                  {r.folder ? (
                    <Folder
                      size={grid ? 46 : 22}
                      color="var(--status-warning)"
                      fill="currentColor"
                      fillOpacity={0.24}
                    />
                  ) : grid ? (
                    <Thumb row={r} />
                  ) : (
                    <FileTypeIcon name={r.name} />
                  )}
                  <span>{r.name}</span>
                </button>
              </div>
              <span>{type(r)}</span>
              <span>{r.folder ? "—" : bytes(r.size)}</span>
              <div className="cloudOps">
                {!uploadName && (
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: ["重命名", "移动", "复制"].map((key) => ({
                        key,
                        label: key,
                      })),
                      onClick: ({ key }) =>
                        organize({ action: key, entries: [r] }),
                    }}
                  >
                    <Button
                      aria-label={"整理 " + r.name}
                      type="text"
                      disabled={busy}
                      icon={<Ellipsis size={16} />}
                    />
                  </Dropdown>
                )}
                {r.folder ? (
                  <Button
                    aria-label={"进入 " + r.name}
                    type="text"
                    disabled={busy}
                    icon={<ChevronRight size={16} />}
                    onClick={() => go(r.id)}
                  />
                ) : (
                  <>
                    <Tooltip title="文件路径">
                      <Button
                        type="text"
                        aria-label={"路径 " + r.name}
                        icon={<Info size={15} />}
                        onClick={() => select(detail === r.id ? null : r.id)}
                      />
                    </Tooltip>
                    <Tooltip title="下载">
                      <Button
                        type="text"
                        aria-label={"下载 " + r.name}
                        disabled={busy}
                        icon={<Download size={16} />}
                        onClick={() => transfer([r])}
                      />
                    </Tooltip>
                  </>
                )}
              </div>
            </div>
            {detail === r.id && (
              <div className="cloudDetail">
                <PathDetail path={"/" + r.id} />
              </div>
            )}
          </div>
        ))}
        {!visible.length && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              query ? "没有匹配的文件或文件夹" : "这个文件夹还没有内容"
            }
          >
            {query && <Button onClick={() => search("")}>清空搜索</Button>}
          </Empty>
        )}
      </div>
      <footer className="row">
        <span>
          {count} 个文件夹 · {visible.length - count} 个文件
        </span>
        {!!chosen.length && (
          <Dropdown
            trigger={["click"]}
            menu={{
              items: ["移动", "复制"].map((key) => ({
                key,
                label: key + "所选",
              })),
              onClick: ({ key }) =>
                organize({
                  action: key,
                  entries: rows.filter((r) => chosen.includes(r.id)),
                }),
            }}
          >
            <Button disabled={busy}>整理所选</Button>
          </Dropdown>
        )}
        {!uploadName && files.length > 0 && (
          <div className="flow">
            <Checkbox
              checked={!!chosen.length && chosen.length === files.length}
              indeterminate={!!chosen.length && chosen.length < files.length}
              onChange={(e) =>
                choose(e.target.checked ? files.map((f) => f.id) : [])
              }
            >
              全选文件
            </Checkbox>
            <Button
              disabled={!chosen.length || busy}
              onClick={() =>
                transfer(files.filter((r) => chosen.includes(r.id)))
              }
            >
              下载所选 ({chosen.length})
            </Button>
          </div>
        )}
        {uploadName && (
          <Button
            type="primary"
            loading={busy}
            icon={<Upload size={16} />}
            onClick={save}
          >
            上传到当前目录
          </Button>
        )}
      </footer>
    </section>
  );
}

function PathDetail({ path }: { path: string }) {
  const [result, update] = useState("复制路径");
  return (
    <>
      <span>{path}</span>
      <Button
        size="small"
        type="link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(path);
            update("已复制");
          } catch {
            update("请选中路径复制");
          }
        }}
      >
        {result}
      </Button>
    </>
  );
}
