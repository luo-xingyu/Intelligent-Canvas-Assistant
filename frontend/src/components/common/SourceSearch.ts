import { useEffect, useState } from "react";
import { api } from "../../api/endpoints";
import { read, modal, previewFile, write } from "../../features/workspace";
import type { Snapshot } from "../../types/canvas";

type Hit = { label: string; group: string; body: string; run: () => void };
type Row = { name: string; id: string; folder: boolean };
export function useSourceSearch(
  snapshot: Snapshot | undefined,
  query: string,
  cloud: boolean,
) {
  const [results, update] = useState<Hit[]>([]);
  const [info, note] = useState("");
  useEffect(() => {
    update([]);
    note("");
    if (!snapshot || !query) return;
    const c = new AbortController();
    const q = query.toLowerCase();
    const timer = setTimeout(async () => {
      const hits: Hit[] = [];
      for (const lesson of read<{ id: string; name: string }[]>(
        "lecture.history",
      )) {
        for (const field of ["notes", "subs", "chapters"]) {
          const entries: [number, string][] = read(
            "lecture." + lesson.id + "." + field,
          );
          const matches = entries
            .filter(([, text]) => text.toLowerCase().includes(q))
            .slice(0, 3);
          for (const match of matches)
            hits.push({
              label: match[1],
              group:
                lesson.name +
                " · " +
                { notes: "笔记", subs: "字幕", chapters: "章节" }[field] +
                " · " +
                [Math.floor(match[0] / 60), Math.floor(match[0] % 60)]
                  .map((n) => String(n).padStart(2, "0"))
                  .join(":"),
              body: "",
              run: () => modal("lectureJump", { lesson, startAt: match[0] }),
            });
        }
      }
      for (const x of Object.values(snapshot.items)) {
        if (x.kind !== "f") continue;
        const annotations: { page: number; text: string; note: string }[] =
          read(x.id + ".highlights");
        for (const h of annotations
          .filter((v) => (v.note + " " + v.text).toLowerCase().includes(q))
          .slice(0, 3)) {
          hits.push({
            label: h.note || h.text,
            group: x.name + " · 批注 · 第 " + h.page + " 页",
            body: h.text,
            run: () => previewFile(x.id, h.page),
          });
        }
        for (const field of ["subs", "notes"]) {
          const entries: [number, string][] = read(x.id + "." + field);
          const match = entries.find(([, text]) =>
            text.toLowerCase().includes(q),
          );
          if (match)
            hits.push({
              label: match[1],
              group: x.name + " · " + Math.floor(match[0]) + " 秒",
              body: "",
              run: () => {
                write(x.id + ".time", match[0]);
                previewFile(x.id);
              },
            });
        }
      }
      try {
        const [notes, found] = await Promise.all([
          api("noteHits", { q: query }, c.signal),
          api("localHits", { q: query }, c.signal),
        ]);
        if (c.signal.aborted) return;
        for (const [id, page, snippet] of notes) {
          const x = snapshot.items[id];
          if (x)
            hits.push({
              label: snippet,
              group: x.name + " · 笔记 · 第 " + page + " 页",
              body: "",
              run: () => previewFile(id, page),
            });
        }

        if (c.signal.aborted) return;
        for (const [id, loc, text] of found) {
          const x = snapshot.items[id];
          if (x)
            hits.push({
              label: text,
              group: x.name + " · " + loc,
              body: "",
              run: () => previewFile(id, Number(loc.match(/\d+/)?.[0] || 1)),
            });
        }
        update([...hits]);
        if (!cloud) return;
        note("正在查找已绑定目录中的文件名…");
        const status = await api(
          "school",
          { site: "pan", op: "status" },
          c.signal,
        );
        if (!status.space) throw Error("请先连接交大云盘");
        const space = "pan." + status.space;
        const folders = new Set(
          Object.values(read<Record<string, string>>(space + ".bindings", {})),
        );
        let failed = 0;
        for (const folder of folders) {
          if (c.signal.aborted) return;
          try {
            const data = await api(
              "school",
              { site: "pan", op: "list", folder },
              c.signal,
            );
            for (const row of data.rows as Row[]) {
              if (!row.folder && row.name.toLowerCase().includes(q))
                hits.unshift({
                  label: row.name,
                  group: "云盘 /" + folder,
                  body: "",
                  run: () =>
                    modal("school", {
                      site: "pan",
                      target: { space, folder, id: row.id },
                    }),
                });
            }
          } catch {
            failed++;
          }
        }
        if (!c.signal.aborted) {
          update([...hits]);
          note(
            !folders.size
              ? "尚未绑定课程目录"
              : failed
                ? failed + " 个目录读取失败"
                : "",
          );
        }
      } catch (e) {
        if (!c.signal.aborted) note((e as Error).message);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [snapshot, query, cloud]);
  return { results, info };
}
