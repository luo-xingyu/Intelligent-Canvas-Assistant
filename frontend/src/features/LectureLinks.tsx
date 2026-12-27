import type { Cue, Lesson } from "./Chapters";
import type { Item } from "../types/canvas";
import type { Outputs } from "../api/endpoints";
type Links = Outputs["align"]["rows"];
import { useState } from "react";
import { Button, Select, Alert, Upload } from "antd";
import { api } from "../api/endpoints";
import { useAppStore } from "../stores/useAppStore";
import { read, write, previewFile } from "./workspace";
import { PlayLesson, historyList, timeText } from "./CampusPreview";
import { confirmAction } from "./confirmAction";

export function LectureLinks({
  lesson,
  subs,
  current,
  player,
  set,
}: {
  lesson: Lesson;
  subs: Cue[];
  current: number;
  player: React.RefObject<HTMLVideoElement>;
  set: (v: Cue[]) => void;
}) {
  const data = useAppStore((s) => s.snapshot),
    key = "lecture." + lesson.id + ".pages";
  const [ids, choose] = useState<string[]>([]),
    [links, mark] = useState(() => read<Links>(key)),
    [msg, report] = useState(""),
    [busy, wait] = useState(false);
  const files = Object.values(data?.items ?? {}).filter(
    (x) => x.kind === "f" && /\.pdf$/i.test(x.name),
  );
  const match = links
    .slice()
    .reverse()
    .find(
      (x) =>
        x.time <= (player.current?.currentTime ?? -1) &&
        (player.current?.currentTime ?? -1) - x.time < 45,
    );
  async function align() {
    wait(true);
    report("");
    try {
      const r = await api("align", { ids, cues: subs });
      write(key, r.rows);
      mark(r.rows);
      report(
        r.rows.length
          ? "已匹配 " + r.rows.length + " 段，点击页码查看。"
          : "没有找到足够相似的段落，请更换课件。",
      );
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      report(e.message);
    } finally {
      wait(false);
    }
  }
  async function transcribe(file: File) {
    if (file.size > 128 * 1024 * 1024)
      return report("请先选择小于 128 MB 的音频片段。");
    if (
      !(await confirmAction(
        "首次使用会下载 Whisper Tiny 模型。音频只在本机处理，转写结果会替换本次显示的字幕，保存前请核对。",
      ))
    )
      return;
    wait(true);
    report("正在准备本地转写…");
    try {
      const { recognize } = await import("./speech");
      const rows = await recognize(file, report);
      if (!rows.length) throw Error("没有识别出语音");
      set(rows);
      report("已生成 " + rows.length + " 条本机字幕。");
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      report("无法完成转写：" + e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <details className="rule">
      <summary>课件联动与本地转写</summary>
      <div className="stack">
        <Select
          aria-label="匹配课件"
          mode="multiple"
          maxCount={5}
          optionFilterProp="label"
          placeholder="选择这节课的 PDF"
          value={ids}
          onChange={choose}
          options={files.map((x) => ({
            label: x.course + " · " + x.name,
            value: x.id,
          }))}
        />
        <div className="flow">
          <Button
            disabled={!ids.length || !subs.length || busy}
            onClick={align}
          >
            按字幕匹配页码
          </Button>
          <Upload
            accept="audio/*,video/mp4"
            disabled={busy}
            beforeUpload={(f) => {
              transcribe(f);
              return false;
            }}
            showUploadList={false}
          >
            <Button disabled={busy}>转写本地音视频</Button>
          </Upload>
        </div>
        {msg && <Alert message={msg} />}
        {match && (
          <Button
            onClick={() => {
              player.current?.pause();
              previewFile(match.id, match.page);
            }}
          >
            当前课件 · {(data?.items ?? {})[match.id]?.name} 第 {match.page} 页
          </Button>
        )}
        <div style={{ maxHeight: 140, overflow: "auto" }}>
          {links
            .filter((x) => (data?.items ?? {})[x.id])
            .map((x) => (
              <div className="flow" key={x.time}>
                <Button
                  type="link"
                  onClick={() => {
                    if (player.current) player.current.currentTime = x.time;
                  }}
                >
                  {timeText(x.time)}
                </Button>
                <Button
                  type="link"
                  onClick={() => {
                    player.current?.pause();
                    previewFile(x.id, x.page);
                  }}
                >
                  {(data?.items ?? {})[x.id].name} · 第 {x.page} 页
                </Button>
              </div>
            ))}
        </div>
      </div>
    </details>
  );
}
export function PageClips({ file, page }: { file: Item; page: number }) {
  const clips = historyList().flatMap((lesson) =>
    read<Links>("lecture." + lesson.id + ".pages")
      .filter((x) => x.id === file.id && x.page === page && x.rev === file.rev)
      .map((x) => ({ ...x, lesson })),
  );
  const [clip, play] = useState<(typeof clips)[number] | null>(null);
  if (!clips.length) return null;
  return (
    <details>
      <summary>本页相关录屏 · {clips.length} 段</summary>
      {clips.map((x) => (
        <Button
          key={x.lesson.id + "-" + x.time}
          type="link"
          onClick={() => play(x)}
        >
          {timeText(x.time)} · {x.lesson.name}
        </Button>
      ))}
      {clip && (
        <PlayLesson
          key={clip.lesson.id + "-" + clip.time}
          lesson={clip.lesson}
          startAt={clip.time}
          onProgress={() => play(null)}
        />
      )}
    </details>
  );
}
