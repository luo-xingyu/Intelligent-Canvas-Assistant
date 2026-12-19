import { useSourceSearch } from "./SourceSearch";
import { study, enterCourse, jump } from "../../features/workspace";
import { Input, Modal, Empty, Checkbox } from "antd";
import { useState } from "react";
import { Search, ArrowRight } from "lucide-react";
import { set, useAppStore } from "../../stores/useAppStore";
import { titles } from "../../bridge";
import FileTypeIcon from "./FileTypeIcon";
export default function CommandPalette() {
  const { palette, snapshot, names } = useAppStore(),
    [query, type] = useState(""),
    [index, focus] = useState(0);
  const [cloud, include] = useState(false);
  const { results, info } = useSourceSearch(
    snapshot,
    palette ? query.trim() : "",
    cloud,
  );
  if (!palette || !snapshot) return null;
  const list = [
    ...titles.map((label, i) => ({
      label: i === 4 ? "课程录屏" : i === 5 ? "交大云盘" : label,
      group: "前往",
      run: () => study.route(i),
      body: "",
    })),
    ...names.map((label, i) => ({
      label,
      group: "课程",
      run: () => enterCourse(i),
      body: "",
    })),
    ...Object.values(snapshot.items).map((x) => ({
      label: x.name,
      group: [x.course, ("folder" in x && x.folder) || x.module]
        .filter(Boolean)
        .join(" · "),
      run: () => jump(x.id),
      body: x.body || "",
    })),
  ]
    .filter((x) =>
      (x.label + x.group + x.body)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .slice(0, 50)
    .concat(results);
  const close = () => {
    set({ palette: false });
    include(false);
    type("");
    focus(0);
  };
  const choose = (i: number) => {
    if (list[i]) {
      close();
      list[i].run();
    }
  };
  return (
    <Modal
      open
      footer={null}
      closable={false}
      onCancel={close}
      data-testid="command-palette"
    >
      <Input
        autoFocus
        id="global"
        data-testid="command-input"
        prefix={<Search />}
        value={query}
        placeholder="搜索课程、作业、已索引正文和视频笔记"
        onChange={(e) => {
          type(e.target.value);
          focus(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") choose(index);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const i = Math.max(
              0,
              Math.min(
                list.length - 1,
                index + (e.key === "ArrowDown" ? 1 : -1),
              ),
            );
            focus(i);
            document
              .getElementById("hit-" + i)
              ?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      {query.trim() && (
        <div className="flow">
          <Checkbox checked={cloud} onChange={(e) => include(e.target.checked)}>
            同时搜索课程云盘目录
          </Checkbox>
          <small>{info}</small>
        </div>
      )}
      <div className="results">
        {list.map((x, i) => (
          <button
            key={i}
            id={"hit-" + i}
            data-testid={"result-" + i}
            className="resource"
            aria-selected={i === index}
            onClick={() => choose(i)}
          >
            {x.group === "前往" ? (
              <ArrowRight />
            ) : (
              <FileTypeIcon name={x.label} />
            )}
            <span>{x.label}</span>
            <small>{x.group}</small>
          </button>
        ))}
        {!list.length && <Empty description="没有找到匹配项" />}
      </div>
    </Modal>
  );
}
