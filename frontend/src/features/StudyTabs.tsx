import { Button, Tag } from "antd";
import { useState, useEffect } from "react";
import { useAppStore } from "../stores/useAppStore";
import { useLook } from "../stores/usePreview";
import { jump, read, write } from "./workspace";
export function pin(id: string) {
  write("openTabs", [...new Set([...read<string[]>("openTabs"), id])]);
  window.dispatchEvent(new Event("study-tabs"));
}
export default function StudyTabs() {
  const { snapshot } = useAppStore();
  const id = useLook((s) => s.id);
  const [tabs, set] = useState<string[]>(() => read<string[]>("openTabs"));
  useEffect(() => {
    function update() {
      set(read<string[]>("openTabs"));
    }
    window.addEventListener("study-tabs", update);
    return () => window.removeEventListener("study-tabs", update);
  }, []);
  if (!snapshot) return null;
  const list = tabs.filter((k) => snapshot.items[k]);
  if (!list.length) return null;
  return (
    <div
      style={{ display: "flex", overflowX: "auto", gap: 6, paddingBottom: 8 }}
    >
      {list.map((k) => (
        <Tag
          key={k}
          color={id === k ? "processing" : undefined}
          closable
          onClose={() => {
            const next = list.filter((x) => x !== k);
            write("openTabs", next);
            set(next);
            window.dispatchEvent(new Event("study-tabs"));
          }}
        >
          <Button
            title={snapshot.items[k].name}
            size="small"
            type="text"
            style={{ maxWidth: 220 }}
            onClick={() => jump(k)}
          >
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
              {snapshot.items[k].name}
            </span>
          </Button>
        </Tag>
      ))}
    </div>
  );
}
