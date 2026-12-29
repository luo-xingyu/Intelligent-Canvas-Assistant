import { useEffect, useState } from "react";
import { Button, Input, Popover, Segmented, Spin, Select } from "antd";
import { api, type Outputs } from "../api/endpoints";
import { read, write } from "./workspace";
export type Layout = "单页" | "双页" | "连续";
export function PdfTools({
  id,
  page,
  count,
  turn,
  zoom,
  scale,
  layout,
  mode,
  rotate,
}: {
  id: string;
  page: number;
  count: number;
  turn: (n: number) => void;
  zoom: number;
  scale: (n: number) => void;
  layout: Layout;
  mode: (v: Layout) => void;
  rotate: () => void;
}) {
  const [open, toggle] = useState(false),
    [nav, set] = useState<Outputs["pdfNav"]>(),
    [query, search] = useState(""),
    [tab, choose] = useState("缩略图"),
    [error, fail] = useState("");
  useEffect(() => {
    if (!open) return;
    const c = new AbortController();
    const timer = setTimeout(
      () => {
        fail("");
        set(undefined);
        api("pdfNav", { id, q: query }, c.signal)
          .then((r) => {
            if (!c.signal.aborted) set(r);
          })
          .catch((e) => {
            if (!c.signal.aborted) fail(e.message);
          });
      },
      query ? 250 : 0,
    );
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [open, id, query]);
  const go = (n: number) => {
    turn(n);
    toggle(false);
  };
  return (
    <>
      <Popover
        open={open}
        onOpenChange={toggle}
        trigger="click"
        placement="bottomLeft"
        content={
          <div style={{ width: 272, display: "grid", gap: 10 }}>
            <Input
              allowClear
              placeholder="查找文档正文"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {!query && (
              <Segmented
                block
                options={["缩略图", "目录", "书签"]}
                value={tab}
                onChange={choose}
              />
            )}
            <div style={{ maxHeight: "45vh", overflowY: "auto" }}>
              {error ||
                (!nav ? (
                  <Spin />
                ) : query ? (
                  nav.matches.length ? (
                    nav.matches.map((m) => (
                      <button
                        className="pdfResult"
                        key={m.page}
                        onClick={() => go(m.page)}
                      >
                        第 {m.page} 页 · {m.title}
                      </button>
                    ))
                  ) : (
                    "未找到匹配正文"
                  )
                ) : tab === "目录" ? (
                  nav.outline.length ? (
                    nav.outline.map((m, i) => (
                      <button
                        className="pdfResult"
                        key={i}
                        style={{ paddingLeft: Math.min(4, m.depth) * 10 }}
                        onClick={() => go(m.page)}
                      >
                        {m.title} · {m.page}
                      </button>
                    ))
                  ) : (
                    "此文档没有内置目录"
                  )
                ) : tab === "书签" ? (
                  read<number[]>(id + ".bookmarks").length ? (
                    read<number[]>(id + ".bookmarks").map((n) => (
                      <Button key={n} type="link" onClick={() => go(n)}>
                        第 {n} 页
                      </Button>
                    ))
                  ) : (
                    "可在「边读边问」中添加书签"
                  )
                ) : (
                  <div className="pdfThumbs">
                    {Array.from({ length: count }, (_, i) => (
                      <button
                        key={i}
                        aria-current={page === i + 1}
                        onClick={() => go(i + 1)}
                      >
                        <img
                          loading="lazy"
                          src={"/reading/" + id + "/" + (i + 1) + "?thumb=1"}
                          alt=""
                        />
                        {i + 1}
                      </button>
                    ))}
                  </div>
                ))}
            </div>
          </div>
        }
      >
        <Button size="small">目录与搜索</Button>
      </Popover>
      <Select
        size="small"
        aria-label="阅读布局"
        value={layout}
        options={["单页", "双页", "连续"].map((value) => ({ value }))}
        onChange={(v) => mode(v as Layout)}
      />
      <Select
        size="small"
        aria-label="缩放比例"
        value={zoom}
        options={[75, 100, 125, 150, 200].map((value) => ({
          value,
          label: value + "%",
        }))}
        onChange={(v) => {
          scale(v);
          write(id + ".zoom", v);
        }}
      />
      <Button size="small" onClick={rotate}>
        旋转
      </Button>
    </>
  );
}
