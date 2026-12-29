import {
  study,
  tell,
  enqueue,
  openCloud,
  dock,
  prepare,
} from "../features/workspace";
import { FileHistory, archiveLabel } from "../features/FileHistory";
import { useTransferStore } from "../stores/useTransferStore";
import {
  Button,
  Dropdown,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tree,
} from "antd";
import type { DataNode } from "antd/es/tree";
import {
  Star,
  Eye,
  Download,
  Ellipsis,
  PanelLeft,
  Search,
  ArrowUp,
} from "lucide-react";
import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { api } from "../api/endpoints";
import type { Material } from "../types/canvas";
import { set, useAppStore } from "../stores/useAppStore";
import { pref, useProfile, useData, date } from "./shared";
import FileTypeIcon from "../components/common/FileTypeIcon";
import { preview } from "../components/common/QuickLookModal";
const PAGE_SIZE = 30;
const folder = (x: Material) => x.folder || x.module?.split(" · ")[0] || "";
const options = (values: string[]) =>
  [...new Set(values.filter(Boolean))].map((value) => ({
    value,
    label: value,
  }));
function tree(rows: Material[]) {
  const nodes: DataNode[] = [];
  for (const x of rows) {
    let level = nodes,
      key = "";
    for (const title of [x.course, ...folder(x).split("/")].filter(Boolean)) {
      key += (key ? "/" : "") + title;
      let node = level.find((n) => n.key === key);
      if (!node) level.push((node = { title, key, children: [] }));
      level = node.children!;
    }
  }
  return nodes;
}
type Hit = [string, string, string, number, string];
// Session only: never restore bulk selections or search text after closing the app.
type FileView = {
  course: string;
  category: string;
  week: number;
  sort: string;
  mode: string;
  expanded: boolean;
  page: number;
  y: number;
  q: string;
};
const views = new Map<string, FileView>();
export default function FilesPage({ scope }: { scope?: string }) {
  const data = useData(),
    key = useProfile(),
    initial = useAppStore((s) => s.fileQuery);
  const viewKey = JSON.stringify([key, scope]);
  const [last] = useState(() => (initial ? undefined : views.get(viewKey)));
  const [page, paginate] = useState(last?.page || 1);
  const [course, filter] = useState(
      scope || initial?.course || last?.course || "",
    ),
    [category, categorize] = useState(last?.category || ""),
    [week, chooseWeek] = useState(last?.week || 0),
    [sort, order] = useState(last?.sort || "modified");
  const [mode, view] = useState(last?.mode || "全部"),
    [body, searchBody] = useState(!!initial),
    [q, type] = useState(initial?.q || last?.q || ""),
    [hits, results] = useState<Hit[]>(),
    [progress, status] = useState("");
  const [path, folderFilter] = useState(""),
    [expanded, expand] = useState(last?.expanded ?? !scope),
    [active, focus] = useState(""),
    [history, compare] = useState<Material>(),
    [selected, choose] = useState<string[]>([]),
    [stars, favorite] = useState(pref<string[]>(key + "stars", []));
  const [batch, sortBatch] = useState(false),
    [name, rename] = useState("复习资料");
  useLayoutEffect(() => {
    if (last) window.scrollTo(0, last.y);
  }, []);
  useLayoutEffect(
    () => () => {
      views.set(viewKey, {
        course,
        category,
        week,
        sort,
        mode,
        expanded,
        page,
        y: window.scrollY,
        q: body ? "" : q,
      });
    },
    [viewKey, course, category, week, sort, mode, expanded, page, q, body],
  );
  const controller = useRef<AbortController>();
  const all = Object.values(data.items).filter(
    (x): x is Material => x.kind === "f",
  );
  const transfers = useTransferStore((s) => s.rows);
  const [notes, noteIds] = useState<string[]>([]);
  useEffect(() => {
    if (mode !== "有笔记") return;
    const c = new AbortController();
    api("noted", {}, c.signal)
      .then((r) => {
        if (!c.signal.aborted) noteIds(r.ids);
      })
      .catch((e) => {
        if (!c.signal.aborted) tell(e.message);
      });
    return () => c.abort();
  }, [mode, data.profile]);
  const recent = pref<string[]>(key + "recent", []),
    downloaded = pref<string[]>(key + "downloads", []);
  const files = all.filter((x) => !course || x.course === course);
  const weeks = course
    ? [...new Set(files.map((x) => x.week || 0).filter(Boolean))].sort(
        (a, b) => a - b,
      )
    : [];
  const pool = files.filter(
    (x) =>
      (!week || week === x.week) &&
      (!category || category === x.category) &&
      (!path || (x.course + "/" + folder(x) + "/").startsWith(path + "/")) &&
      (mode === "全部" ||
        (mode === "离线可用"
          ? x.cached ||
            transfers.some((t) => t.id === x.id && t.status === "已缓存")
          : mode === "已归档"
            ? archiveLabel(x) === "已归档"
            : mode === "作业附件"
              ? x.category === "作业附件"
              : mode === "有笔记"
                ? notes.includes(x.id)
                : (mode === "收藏"
                    ? stars
                    : mode === "最近"
                      ? recent
                      : downloaded
                  ).includes(x.id))),
  );
  const rows = pool
    .filter((x) =>
      body
        ? !hits || hits.some((h) => h[0] === x.id)
        : x.name.toLowerCase().includes(q.trim().toLowerCase()),
    )
    .sort((a, b) =>
      mode === "最近"
        ? recent.indexOf(a.id) - recent.indexOf(b.id)
        : sort === "size"
          ? (b.size || 0) - (a.size || 0)
          : sort === "name"
            ? a.name.localeCompare(b.name)
            : sort === "category"
              ? (a.category || "").localeCompare(b.category || "")
              : (b.modified || "").localeCompare(a.modified || ""),
    );
  const pending = pool.filter(
    (x) =>
      x.indexed === false &&
      /\.(pdf|pptx|docx|txt|md|csv|png|jpg|jpeg)$/i.test(x.name),
  );
  function resetSearch() {
    paginate(1);
    controller.current?.abort();
    results(undefined);
    status("");
  }
  function reset() {
    resetSearch();
    filter(scope || "");
    categorize("");
    chooseWeek(0);
    order("modified");
    view("全部");
    type("");
    folderFilter("");
    searchBody(false);
  }
  function pick(ids: string[]) {
    choose(ids);
    study.choose(ids);
  }
  async function lookup() {
    resetSearch();
    const current = new AbortController();
    controller.current = current;
    try {
      for (const [i, x] of pending.entries()) {
        status("正在补全索引 " + (i + 1) + " / " + pending.length);
        const res = await api("index", { ids: [x.id] }, current.signal);
        Object.assign(x, res.items[x.id]);
      }
      if (q.trim()) {
        status("正在检索…");
        results(
          pool.length
            ? await api(
                "search",
                { q, ids: pool.map((x) => x.id) },
                current.signal,
              )
            : [],
        );
      }
    } catch (e) {
      if (!current.signal.aborted) tell((e as Error).message);
    } finally {
      if (controller.current === current) status("");
    }
  }
  useEffect(() => {
    if (initial && !scope) {
      set({ fileQuery: undefined });
      void lookup();
    }
    return () => controller.current?.abort();
  }, []);
  function look(id: string, n = 1) {
    focus(id);
    preview(
      rows.map((x) => x.id),
      id,
      n,
    );
  }
  const controls = (
    <Select
      aria-label="搜索模式"
      data-testid="search-mode"
      variant="borderless"
      value={body ? "搜正文内容" : "按文件名"}
      options={options(["按文件名", "搜正文内容"])}
      onChange={(v) => {
        resetSearch();
        searchBody(v === "搜正文内容");
      }}
    />
  );
  return (
    <div
      className="files sheet"
      onKeyDown={(e) => {
        if (
          (e.ctrlKey || e.metaKey) &&
          e.key.toLowerCase() === "a" &&
          !(e.target as HTMLElement).closest(
            "input,textarea,[contenteditable=true]",
          )
        ) {
          e.preventDefault();
          pick(rows.map((x) => x.id));
        }
      }}
    >
      {history && (
        <FileHistory file={history} close={() => compare(undefined)} />
      )}
      <div className="flow between">
        <Select
          style={{ minWidth: 132 }}
          aria-label="资料范围"
          data-testid="file-view"
          value={mode}
          options={[
            "全部",
            "收藏",
            "最近",
            "已下载",
            "离线可用",
            "已归档",
            "作业附件",
            "有笔记",
          ].map((value) => ({
            value,
            label: value === "全部" ? "全部资料" : value,
          }))}
          onChange={(v) => {
            resetSearch();
            view(v);
          }}
        />
        <Input
          id="q"
          data-testid="file-search"
          className="fileQuery"
          allowClear
          prefix={
            <span
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {controls}
            </span>
          }
          value={q}
          onChange={(e) => {
            resetSearch();
            type(e.target.value);
          }}
          placeholder={body ? "输入知识点，按回车检索" : "输入文件名"}
          onPressEnter={() => body && lookup()}
          suffix={
            <Button
              type="text"
              title="搜索内容"
              data-testid="search-content"
              icon={<Search />}
              onClick={() => body && lookup()}
            />
          }
        />
      </div>
      <div className="flow filterRow">
        <Button
          aria-expanded={expanded}
          aria-label="切换目录"
          title="切换目录"
          data-testid="toggle-tree"
          icon={<PanelLeft />}
          onClick={() => expand(!expanded)}
        />
        {!scope && (
          <Select
            placeholder="全部课程"
            data-testid="file-course"
            allowClear
            value={course || undefined}
            options={options(all.map((x) => x.course))}
            onChange={(v) => {
              resetSearch();
              filter(v || "");
              folderFilter("");
              chooseWeek(0);
              categorize("");
            }}
          />
        )}
        {!!weeks.length && (
          <Select
            placeholder="周次"
            allowClear
            value={week || undefined}
            options={weeks.map((value) => ({
              value,
              label: "第 " + value + " 周",
            }))}
            onChange={(v) => {
              resetSearch();
              chooseWeek(v || 0);
            }}
          />
        )}
        <Select
          allowClear
          placeholder="资料类型"
          value={category || undefined}
          options={options(files.map((x) => x.category || ""))}
          onChange={(v) => {
            resetSearch();
            categorize(v || "");
          }}
        />
        <Select
          value={sort}
          options={Object.entries({
            modified: "最近更新",
            name: "文件名",
            size: "文件大小",
            category: "资料类型",
          }).map(([value, label]) => ({ value, label }))}
          onChange={order}
        />
        <Button type="text" onClick={reset}>
          重置
        </Button>
        <Button type="link" onClick={() => pick(rows.map((x) => x.id))}>
          全选结果 · {rows.length}
        </Button>
      </div>
      {body && (progress || pending.length > 0) && (
        <div className="demoNote">
          {progress || "还有 " + pending.length + " 份资料未建立正文索引"}
          <Button onClick={progress ? resetSearch : lookup}>
            {progress ? "停止" : "补全索引"}
          </Button>
        </div>
      )}
      <div className={"fileGrid " + (expanded ? "treeOpen" : "")}>
        {expanded && (
          <div className="tree">
            <Button
              type="text"
              onClick={() => {
                folderFilter("");
                resetSearch();
              }}
            >
              全部目录
            </Button>
            <Tree.DirectoryTree
              defaultExpandAll
              treeData={tree(files)}
              selectedKeys={path ? [path] : []}
              onSelect={(v) => {
                resetSearch();
                folderFilter(String(v[0] || ""));
              }}
            />
          </div>
        )}
        <Table<Material>
          size="middle"
          dataSource={rows}
          rowKey="id"
          pagination={{
            current: Math.min(
              page,
              Math.max(1, Math.ceil(rows.length / PAGE_SIZE)),
            ),
            onChange: paginate,
            pageSize: PAGE_SIZE,
            hideOnSinglePage: true,
            showSizeChanger: false,
          }}
          scroll={{ x: 650 }}
          tableLayout="fixed"
          rowSelection={{
            hideSelectAll: rows.length <= PAGE_SIZE,
            columnTitle: (node) =>
              rows.length > PAGE_SIZE ? (
                <span title="全选本页">{node}</span>
              ) : null,
            selectedRowKeys: selected,
            preserveSelectedRowKeys: true,
            onChange: (v) => pick(v.map(String)),
          }}
          rowClassName={(x) => "fileLine " + (active === x.id ? "focused" : "")}
          onRow={(x) => ({
            tabIndex: 0,
            "data-testid": "file-" + x.id,
            onClick: (e) => {
              if (!(e.target as HTMLElement).closest("input,button,label,a")) {
                if (e.shiftKey && active && rows.some((i) => i.id === active)) {
                  const a = rows.findIndex((i) => i.id === active),
                    b = rows.indexOf(x);
                  pick(
                    rows
                      .slice(Math.min(a, b), Math.max(a, b) + 1)
                      .map((i) => i.id),
                  );
                  return;
                }
                if (e.ctrlKey || e.metaKey)
                  pick(
                    selected.includes(x.id)
                      ? selected.filter((id) => id !== x.id)
                      : [...selected, x.id],
                  );
              }
              focus(x.id);
              if (!(e.target as HTMLElement).closest("input,button,label"))
                e.currentTarget.focus();
            },
            onKeyDown: (e) => {
              if (
                e.target === e.currentTarget &&
                (e.code === "Space" || e.key === "Enter")
              ) {
                e.preventDefault();
                look(x.id);
              }
            },
            onContextMenu: (e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement)
                .querySelector<HTMLButtonElement>('button[title="更多"]')
                ?.click();
            },
            onDoubleClick: () => look(x.id),
          })}
          columns={[
            {
              title: "收藏",
              width: 57,
              render: (_, x) => (
                <Button
                  aria-pressed={stars.includes(x.id)}
                  aria-label={
                    (stars.includes(x.id) ? "取消收藏 " : "收藏 ") + x.name
                  }
                  title="收藏"
                  type="text"
                  icon={
                    <Star
                      fill={stars.includes(x.id) ? "currentColor" : "none"}
                    />
                  }
                  onClick={() => {
                    const list = stars.includes(x.id)
                      ? stars.filter((id) => id !== x.id)
                      : [...stars, x.id];
                    favorite(list);
                    localStorage.setItem(key + "stars", JSON.stringify(list));
                  }}
                />
              ),
            },
            {
              title: "名称",
              render: (_, x) => (
                <>
                  <div className="fileTitle">
                    <FileTypeIcon name={x.name} />
                    <span>
                      {x.name}
                      <small>
                        {[
                          transfers.find(
                            (t) =>
                              t.id === x.id &&
                              [
                                "传输中",
                                "等待",
                                "暂停",
                                "失败",
                                "已缓存",
                              ].includes(t.status),
                          )?.status ||
                            (x.cached
                              ? "已缓存"
                              : x.unavailable
                                ? "不可下载"
                                : "仅在线"),
                          downloaded.includes(x.id) ? "已下载过" : "",
                          archiveLabel(x),
                          x.course,
                          folder(x) || x.category,
                          x.week ? "第 " + x.week + " 周" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                  </div>
                  {hits
                    ?.filter((h) => h[0] === x.id)
                    .map((h, i) => (
                      <button
                        className="snippet"
                        key={i}
                        onClick={() =>
                          look(x.id, Number(h[1]?.match(/\d+/)?.[0] || 1))
                        }
                      >
                        {h[1]} ·{" "}
                        {h[2].split(q).map((part, j) => (
                          <span key={j}>
                            {j > 0 && <mark>{q}</mark>}
                            {part}
                          </span>
                        ))}
                      </button>
                    ))}
                </>
              ),
            },
            {
              title: "大小",
              hidden: !files.some((file) => file.size != null),
              align: "right",
              width: 90,
              render: (_, x) =>
                x.size != null
                  ? x.size >= 1048576
                    ? (x.size / 1048576).toFixed(1) + " MB"
                    : Math.ceil(x.size / 1024) + " KB"
                  : "—",
            },
            {
              title: "更新时间",
              hidden: !files.some((file) => file.modified),
              width: 110,
              align: "right",
              render: (_, x) => (x.modified ? date(x.modified) : "—"),
            },
            {
              title: "操作",
              fixed: "right",
              width: 128,
              render: (_, x) => (
                <Space size={0}>
                  <Button
                    title="预览"
                    type="text"
                    icon={<Eye />}
                    onClick={() => look(x.id)}
                  />
                  <Button
                    title="下载"
                    type="text"
                    icon={<Download />}
                    onClick={() => enqueue([x.id])}
                  />
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: [
                        {
                          key: "preview",
                          label: "预览",
                          onClick: () => look(x.id),
                        },
                        {
                          key: "download",
                          label: "下载到本机",
                          onClick: () => enqueue([x.id]),
                        },
                        {
                          key: "history",
                          label: "查看版本变化",
                          onClick: () => compare(x),
                        },
                        {
                          key: "cloud",
                          label: "上传到交大云盘",
                          onClick: () => openCloud(x.id),
                        },
                        {
                          key: "ai",
                          label: "随课问 AI",
                          onClick: () => dock([x.id]),
                        },
                        {
                          key: "label",
                          label: "修改资料类型",
                          onClick: () => study.label([x.id]),
                        },
                      ],
                    }}
                  >
                    <Button type="text" title="更多" icon={<Ellipsis />} />
                  </Dropdown>
                </Space>
              ),
            },
          ]}
        />
      </div>
      {!!selected.length && (
        <div className="selection flow" data-testid="file-actions">
          <b>
            已选 {selected.length} 项
            {selected.some((id) => !rows.some((x) => x.id === id)) &&
              "（含其他筛选结果）"}
          </b>
          <Button onClick={() => enqueue(selected)}>下载到本机</Button>
          <Button onClick={() => enqueue(selected, true)}>写入同步目录</Button>
          <Button onClick={() => dock(selected)}>问 AI</Button>
          <Button onClick={() => study.label(selected)}>修改资料类型</Button>
          <Button type="primary" onClick={() => sortBatch(true)}>
            打包 / 合并 / 摘要
          </Button>
          <Button onClick={() => pick([])}>取消选择</Button>
        </div>
      )}
      <Modal
        open={batch}
        title="排序与导出"
        data-testid="batch"
        onCancel={() => sortBatch(false)}
        footer={null}
      >
        {selected.map((id, i) => (
          <div className="preference" key={id}>
            {data.items[id]?.name}
            <Button
              disabled={!i}
              icon={<ArrowUp />}
              onClick={() => {
                const a = selected.slice();
                a.splice(i - 1, 0, ...a.splice(i, 1));
                pick(a);
              }}
            />
          </div>
        ))}
        <Input
          aria-label="压缩包目录"
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <div className="flow filterRow">
          {Object.entries({
            download: "批量下载",
            merge: "合并资料",
            summary: "生成摘要",
          }).map(([op, title]) => (
            <Button
              key={op}
              onClick={() => {
                sortBatch(false);
                prepare(op, selected, { folder: name, topic: q });
              }}
            >
              {title}
            </Button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
