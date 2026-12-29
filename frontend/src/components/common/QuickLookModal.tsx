import { PdfTools, type Layout } from "../../features/PdfTools";
import { PageLayer } from "../../features/PageLayer";
import StudyTabs, { pin } from "../../features/StudyTabs";
import ReadingPane from "../../features/ReadingPane";
import { SaveButton } from "./SaveButton";
import { useState, useEffect, useRef } from "react";
import {
  Button,
  Modal,
  Input,
  Alert,
  InputNumber,
  Slider,
  Select,
  Tabs,
  Tree,
  Spin,
} from "antd";
import { useLook, closePreview } from "../../stores/usePreview";
import DOMPurify from "dompurify";
import { api } from "../../api/endpoints";
import { useAppStore } from "../../stores/useAppStore";
import {
  tell,
  dock,
  typeset,
  openCloud,
  read,
  write,
  saveToSyncFolder,
} from "../../features/workspace";
export function preview(
  ids: string[],
  id: string,
  page = Number(read(id + ".readingPage")) || 1,
) {
  write(
    "recent",
    [id, ...read<string[]>("recent").filter((v: string) => v !== id)].slice(
      0,
      50,
    ),
  );
  useLook.setState({ ids, id, page });
}
type Entry = [number, string];
export function Media({ id, url }: { id: string; url: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [notes, update] = useState<Entry[]>(read(id + ".notes")),
    [subs, load] = useState<Entry[]>(read(id + ".subs")),
    [note, type] = useState(""),
    [query, search] = useState("");
  const rows = [...notes, ...subs]
    .sort((a, b) => a[0] - b[0])
    .filter((x) => x[1].includes(query));
  async function importFile(file?: File) {
    if (!file) return;
    const text = (await file.text()).replace(/\r/g, "");
    const entries: Entry[] = text.split(/\n\n+/).flatMap((block) => {
      const m = block.match(
        /(?:(\d+):)?(\d\d):(\d\d)[.,]\d+ -->[^\n]*\n([\s\S]+)/,
      );
      return m
        ? [[+(m[1] || 0) * 3600 + +m[2] * 60 + +m[3], m[4]] as Entry]
        : [];
    });
    write(id + ".subs", entries);
    load(entries);
  }
  return (
    <>
      <video
        id="movie"
        ref={video}
        src={url}
        controls
        playsInline
        onLoadedMetadata={(e) =>
          (e.currentTarget.currentTime = Number(read(id + ".time") || 0))
        }
        onTimeUpdate={(e) =>
          write(
            id + ".time",
            e.currentTarget.ended ? 0 : e.currentTarget.currentTime,
          )
        }
        onError={() => tell("此编码不支持，请下载播放")}
      />
      <div className="flow">
        <Select
          popupMatchSelectWidth={false}
          aria-label="倍速"
          defaultValue={1}
          onChange={(value) => {
            video.current!.playbackRate = value;
          }}
          options={[0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => ({
            value,
            label: value + "×",
          }))}
        />
        <Input
          id="note"
          className="grow"
          value={note}
          placeholder="记录当前时间点的重点"
          onChange={(e) => type(e.target.value)}
        />
        <Button
          disabled={!note.trim()}
          onClick={() => {
            const next: Entry[] = [
              ...notes,
              [video.current!.currentTime, note],
            ];
            write(id + ".notes", next);
            update(next);
            type("");
          }}
        >
          记笔记
        </Button>
      </div>
      <div className="flow">
        <Button
          onClick={() => document.getElementById("subtitle-file")?.click()}
        >
          导入字幕
        </Button>
        <input
          type="file"
          hidden
          id="subtitle-file"
          accept=".srt,.vtt"
          onChange={(e) => {
            void importFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Input
          id="subSearch"
          className="grow"
          placeholder="搜索字幕和笔记"
          onChange={(e) => search(e.target.value)}
        />
        <Button
          onClick={() =>
            dock(
              [id],
              "总结这些课堂内容，保留时间点",
              document.getElementById("timeline")!.innerText,
            )
          }
        >
          总结选中范围
        </Button>
      </div>
      <div id="timeline">
        {rows.map(([t, text], i) => (
          <Button
            type="text"
            key={i}
            onClick={() => (video.current!.currentTime = t)}
          >
            {new Date(t * 1000).toISOString().slice(11, 19)}　{text}
          </Button>
        ))}
      </div>
    </>
  );
}
type Branch = { key: string; title: string; children?: Branch[] };
function tree(files: string[]) {
  const root: Branch[] = [];
  for (const path of files) {
    const bits = path.split("/");
    let list = root,
      key = "";
    bits.forEach((title, i) => {
      key += title + "/";
      if (i === bits.length - 1) {
        list.push({ key: path, title });
        return;
      }
      let node = list.find((n) => n.key === key);
      if (!node) {
        node = { key, title, children: [] };
        list.push(node);
      }
      list = node.children!;
    });
  }
  return root;
}
function Paper({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => typeset(ref.current!), [html]);
  return (
    <div
      className="paper prose"
      ref={ref}
      dangerouslySetInnerHTML={{
        __html: DOMPurify.sanitize(html, {
          FORBID_ATTR: ["style", "color", "bgcolor"],
        }),
      }}
    />
  );
}
export function Reader({
  cloud = false,
  id,
  page,
  name,
}: {
  id: string;
  page: number;
  name: string;
  cloud?: boolean;
}) {
  const [member, choose] = useState<string>(),
    [index, turn] = useState(page - 1),
    [error, fail] = useState(""),
    [result, set] = useState<Awaited<ReturnType<typeof api<"read">>>>();
  useEffect(() => {
    const c = new AbortController();
    fail("");
    set(undefined);
    const response = cloud
      ? (api(
          "school",
          { site: "pan", op: "preview", path: id, member },
          c.signal,
        ) as Promise<Awaited<ReturnType<typeof api<"read">>>>)
      : api("read", { id, member }, c.signal);
    response
      .then((r) => {
        turn((i) => Math.max(0, Math.min(i, (r.parts?.length || 1) - 1)));
        set(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [id, member, cloud]);
  const parts = result?.parts || [];
  return (
    <>
      {member && <Button onClick={() => choose(undefined)}>← 压缩包</Button>}
      {error ? (
        <Alert type="error" message={error} />
      ) : !result ? (
        <Spin />
      ) : result.files ? (
        <Tree.DirectoryTree
          treeData={tree(result.files)}
          onSelect={(_, v) => {
            if (!v.node.children) {
              turn(0);
              choose(String(v.node.key));
            }
          }}
        />
      ) : (
        <>
          {parts.length > 1 &&
            (/\.xlsx$/i.test(member || name) ? (
              <Tabs
                activeKey={String(index)}
                onChange={(i) => turn(+i)}
                items={parts.map(([label], i) => ({ label, key: String(i) }))}
              />
            ) : (
              <div className="flow">
                <Button disabled={!index} onClick={() => turn(index - 1)}>
                  上一页
                </Button>
                <Select
                  popupMatchSelectWidth={false}
                  aria-label="页码"
                  value={index}
                  onChange={(value) => turn(value)}
                  options={parts.map(([label], value) => ({ label, value }))}
                />
                <Button
                  disabled={index >= parts.length - 1}
                  onClick={() => turn(index + 1)}
                >
                  下一页
                </Button>
              </div>
            ))}
          <Paper html={parts[index]?.[1] || "无可预览的内容"} />
        </>
      )}
    </>
  );
}
export function Photo({ url }: { url: string }) {
  const [angle, rotate] = useState(0),
    [zoom, scale] = useState(100);
  return (
    <>
      <Button onClick={() => rotate(angle + 90)}>旋转</Button>
      <Slider min={50} max={250} value={zoom} onChange={scale} />
      <img
        alt="预览"
        src={url}
        style={{
          maxWidth: "100%",
          transform: "rotate(" + angle + "deg) scale(" + zoom / 100 + ")",
        }}
      />
    </>
  );
}
export function PDFReader({
  id,
  page,
  turn,
}: {
  id: string;
  page: number;
  turn: (page: number) => void;
}) {
  const [zoom, scale] = useState(() => read<number>(id + ".zoom", 100)),
    [angle, spin] = useState(0),
    [layout, mode] = useState<Layout>("单页");
  useEffect(() => {
    if (layout === "连续")
      document
        .getElementById("sheet-" + page)
        ?.scrollIntoView({ block: "start" });
  }, [layout, page]);
  const [count, setCount] = useState(0),
    [native, original] = useState(false),
    [failed, fail] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    api("pageText", { id, page }, ctrl.signal)
      .then((r) => {
        setCount(r.count);
        if (r.page !== page) turn(r.page);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => ctrl.abort();
  }, [id]);
  useEffect(() => {
    const move = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select") || native)
        return;
      if (e.key === "ArrowRight" && page < count) {
        e.preventDefault();
        turn(page + 1);
      }
      if (e.key === "ArrowLeft" && page > 1) {
        e.preventDefault();
        turn(page - 1);
      }
    };
    window.addEventListener("keydown", move);
    return () => window.removeEventListener("keydown", move);
  }, [page, count, native]);
  return (
    <>
      <div className="pdfNav flow">
        {!native && (
          <>
            <Button
              size="small"
              disabled={page <= 1}
              onClick={() => turn(page - 1)}
            >
              上一页
            </Button>
            <InputNumber
              key={page}
              aria-label="跳转页码"
              size="small"
              min={1}
              max={count || undefined}
              defaultValue={page}
              controls={false}
              style={{ width: 58 }}
              onPressEnter={(e) => e.currentTarget.blur()}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n > 0 && n <= count) turn(n);
                else e.target.value = String(page);
              }}
            />{" "}
            / {count || "…"}
            <Button
              size="small"
              disabled={page >= count}
              onClick={() => turn(page + 1)}
            >
              下一页
            </Button>
          </>
        )}
        {!native && (
          <PdfTools
            {...{ id, page, count, turn, zoom, scale, layout, mode }}
            rotate={() => spin((angle + 90) % 360)}
          />
        )}
        <Button type="link" size="small" onClick={() => original(!native)}>
          {native ? "返回分页" : "原版 PDF"}
        </Button>
      </div>
      {native ? (
        <iframe
          title="PDF 预览"
          src={
            (id.startsWith("pan-")
              ? "/campus-media/" + id.slice(4)
              : "/file/" + id) +
            "#pagemode=none&page=" +
            page
          }
        />
      ) : failed ? (
        <Alert
          type="warning"
          message="此页无法渲染，请切换到原版 PDF 或下载原件。"
        />
      ) : (
        <div
          style={{
            display: "grid",
            alignItems: "start",
            width: zoom + "%",
            gap: 10,
            gridTemplateColumns: layout === "双页" ? "1fr 1fr" : "1fr",
          }}
        >
          {(layout === "连续"
            ? Array.from({ length: count || 1 }, (_, i) => i + 1)
            : layout === "双页" && page < count
              ? [page, page + 1]
              : [page]
          ).map((n) => (
            <img
              className="pdfSheet"
              key={n}
              id={"sheet-" + n}
              loading={n === page ? "eager" : "lazy"}
              style={{
                scrollMarginTop: 70,
                minHeight: layout === "连续" ? 320 : 0,
                maxWidth: "100%",
              }}
              src={"/reading/" + id + "/" + n + "?rotation=" + angle}
              alt={"第 " + n + " 页"}
              onError={() => fail(true)}
            />
          ))}
        </div>
      )}
    </>
  );
}
export default function QuickLookModal() {
  const [side, toggle] = useState(false),
    [excerpt, select] = useState("");
  const { ids, id, page } = useLook(),
    file = useAppStore((s) => s.snapshot?.items[id]),
    i = ids.indexOf(id);
  useEffect(() => {
    select("");
    if (!id) {
      toggle(false);
      return;
    }
    function move(e: KeyboardEvent) {
      if (e.key === "Escape") {
        closePreview();
        return;
      }
      if (
        (e.target as HTMLElement).closest(
          "input,textarea,select,video,[role=slider]",
        )
      )
        return;
      const next =
        e.key === "ArrowDown"
          ? ids[i + 1]
          : e.key === "ArrowUp"
            ? ids[i - 1]
            : null;
      if (next) {
        e.preventDefault();
        preview(ids, next);
      }
    }
    window.addEventListener("keydown", move);
    return () => window.removeEventListener("keydown", move);
  }, [id, i, ids]);
  if (!file) return null;
  function turn(value: number) {
    select("");
    document.getElementById("fileBody")?.scrollTo(0, 0);
    write(id + ".readingPage", value);
    useLook.setState({ page: value });
  }
  const url = "/file/" + id;
  return (
    <Modal
      open
      zIndex={1120}
      width="90vw"
      style={{ top: "4vh" }}
      title={file.name}
      footer={null}
      onCancel={closePreview}
      data-testid="quick-look"
    >
      <StudyTabs />
      <div className="flow lookTools">
        <Button disabled={i <= 0} onClick={() => preview(ids, ids[i - 1])}>
          上一份 ↑
        </Button>
        <Button disabled={!ids[i + 1]} onClick={() => preview(ids, ids[i + 1])}>
          下一份 ↓
        </Button>
        <Button type="primary" onClick={() => toggle(!side)}>
          {side ? "收起侧栏" : "边读边问"}
        </Button>
        <Button
          onClick={() => {
            closePreview();
            openCloud(id);
          }}
        >
          上传到交大云盘
        </Button>
        {"showDirectoryPicker" in window && (
          <SaveButton
            label="保存到云盘同步目录"
            save={(report) => saveToSyncFolder(id, report)}
          />
        )}
        <Button onClick={() => pin(id)}>固定标签</Button>
        <a download href={url}>
          下载原件
        </a>
      </div>
      <div
        className={side ? "readingSplit" : ""}
        onMouseUp={() => {
          const text = window.getSelection()?.toString().trim();
          if (text) select(text.slice(0, 4500));
        }}
      >
        <div key={id} id="fileBody">
          {/\.pdf$/i.test(file.name) ? (
            side ? (
              <PageLayer key={page} id={id} page={page}>
                <img
                  key={page}
                  src={"/reading/" + id + "/" + page}
                  alt={"第 " + page + " 页"}
                  style={{ width: "100%", display: "block" }}
                  onError={() => tell("页面渲染失败，请收起侧栏并选择原版 PDF")}
                />
              </PageLayer>
            ) : (
              <PDFReader key={id} id={id} page={page} turn={turn} />
            )
          ) : /\.(mp4|webm|mov|m4v|ogv|mp3|ogg|wav|m4a)$/i.test(file.name) ? (
            <Media id={id} url={url} />
          ) : /\.(png|jpg|jpeg|gif|webp)$/i.test(file.name) ? (
            <Photo url={url} />
          ) : (
            <Reader name={file.name} id={id} page={page} />
          )}
        </div>
        {side && (
          <ReadingPane
            key={id}
            file={file}
            page={page}
            turn={turn}
            selection={excerpt}
            clear={() => select("")}
          />
        )}
      </div>
    </Modal>
  );
}
