import { create } from "zustand";
import { Button, Input, Popconfirm } from "antd";
import { useState, useLayoutEffect, useRef } from "react";
import { write } from "./workspace";
export const layer = create(() => ({ lines: [], rects: [], marks: [] }));
const pct = (n) => 100 * n + "%";
function box([x, y, w, h]) {
  return {
    position: "absolute",
    left: pct(x),
    top: pct(y),
    width: pct(w),
    height: pct(h),
  };
}
export function PageLayer({ id, page, children }) {
  const { lines, marks, id: active, page: p } = layer();
  const ref = useRef();
  useLayoutEffect(() => {
    const fit = () =>
      ref.current?.querySelectorAll("span").forEach((el) => {
        el.style.fontSize = el.offsetHeight + "px";
        el.style.transform =
          "scaleX(" +
          el.offsetWidth / Math.max(el.firstChild.offsetWidth, 1) +
          ")";
      });
    const observer = new ResizeObserver(fit);
    observer.observe(ref.current);
    fit();
    return () => observer.disconnect();
  }, [lines]);
  function capture() {
    const s = window.getSelection(),
      el = ref.current;
    if (
      !s.rangeCount ||
      !el.contains(s.anchorNode) ||
      !el.contains(s.focusNode)
    )
      return;
    const b = el.getBoundingClientRect();
    const rects = [...s.getRangeAt(0).getClientRects()]
      .filter((r) => r.width && r.height)
      .map((r) => [
        (r.left - b.left) / b.width,
        (r.top - b.top) / b.height,
        r.width / b.width,
        r.height / b.height,
      ]);
    layer.setState({ rects });
  }
  return (
    <div
      ref={ref}
      style={{ position: "relative", overflow: "hidden", lineHeight: 0 }}
      onMouseUp={capture}
    >
      {children}
      {active === id && p === page && (
        <>
          {marks
            .filter((m) => m.page === page)
            .map((m) =>
              m.rects.map((r, i) => (
                <div
                  key={m.id + ":" + i}
                  data-mark={m.id}
                  style={{
                    ...box(r),
                    background: "rgba(255,194,28,.43)",
                    pointerEvents: "none",
                    mixBlendMode: "multiply",
                  }}
                />
              )),
            )}
          {lines.map(([text, ...r], i) => (
            <span
              key={i}
              style={{
                ...box(r),
                whiteSpace: "pre",
                color: "transparent",
                lineHeight: 1,
                transformOrigin: "left top",
                userSelect: "text",
                cursor: "text",
              }}
            >
              <i style={{ fontStyle: "normal", display: "inline-block" }}>
                {text}
              </i>
            </span>
          ))}
        </>
      )}
    </div>
  );
}
export function AnnotationList({ file, turn, page, selection, clear, append }) {
  const { marks, rects, id } = layer(),
    [note, set] = useState("");
  function update(next) {
    write(file.id + ".highlights", next);
    layer.setState({ marks: next, rects: [] });
    clear();
    set("");
  }
  if (id !== file.id) return null;
  return (
    <>
      {selection && rects.length ? (
        <>
          <Input.TextArea
            rows={2}
            value={note}
            onChange={(e) => set(e.target.value)}
            placeholder="写下想法，或直接高亮"
          />
          <Button
            type="primary"
            onClick={() =>
              update([
                { id: Date.now(), text: selection, note, page, rects },
                ...marks,
              ])
            }
          >
            保存高亮
          </Button>
        </>
      ) : (
        <small>在 PDF 正文上拖选文字即可批注。若无法选中，请展开「本页文字」摘录到笔记。</small>
      )}
      {marks.map((m) => (
        <section key={m.id}>
          <Button
            type="link"
            onClick={() => {
              turn(m.page);
              setTimeout(
                () =>
                  document
                    .querySelector('[data-mark="' + m.id + '"]')
                    ?.scrollIntoView({ block: "center" }),
                250,
              );
            }}
          >
            回到第 {m.page} 页
          </Button>
          <blockquote>{m.text}</blockquote>
          {m.note}
          <div>
            <Button
              type="text"
              onClick={() => {
                turn(m.page);
                append("> " + m.text + "\n\n" + m.note, m.page);
              }}
            >
              追加到笔记
            </Button>
            <Popconfirm
              title="删除此处高亮和批注？"
              onConfirm={() => update(marks.filter((x) => x !== m))}
            >
              <Button type="text">删除</Button>
            </Popconfirm>
          </div>
        </section>
      ))}
    </>
  );
}
