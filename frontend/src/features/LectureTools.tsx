import { LectureLinks } from "./LectureLinks";
import { Chapters, type Cue, type Lesson } from "./Chapters";
import { useEffect, useState, useRef } from "react";
import { Button, Input, Select, Alert, Segmented, Checkbox } from "antd";
import { api } from "../api/endpoints";
import { read, write, tell } from "./workspace";
import { timeText } from "./CampusPreview";
export default function LectureTools({
  lesson,
  player,
  position,
}: {
  lesson: Lesson;
  player: React.RefObject<HTMLVideoElement>;
  position: number;
}) {
  const key = "lecture." + lesson.id;
  const [mode, select] = useState("笔记"),
    [text, type] = useState(""),
    [query, search] = useState(""),
    [notes, save] = useState<Cue[]>(() => read<Cue[]>(key + ".notes")),
    [subs, set] = useState<Cue[]>(() => read<Cue[]>(key + ".subs")),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [follow, track] = useState(true);
  const focus = useRef<HTMLButtonElement>(null);
  let current = subs.length - 1;
  while (current >= 0 && subs[current][0] > position) current--;
  useEffect(() => {
    if (follow && !query && mode === "字幕")
      focus.current?.scrollIntoView({ block: "nearest" });
  }, [current, mode, query, follow]);
  async function load() {
    if (busy || subs.length) return;
    wait(true);
    fail("");
    try {
      const r = await api("school", {
        site: "video",
        op: "transcript",
        id: lesson.id,
      });
      set(
        r.rows.map((row) => {
          if (
            !Array.isArray(row) ||
            typeof row[0] !== "number" ||
            typeof row[1] !== "string"
          )
            throw Error("字幕格式错误");
          return [row[0], row[1]];
        }),
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : "读取字幕失败");
    } finally {
      wait(false);
    }
  }
  function mark() {
    if (!player.current) return;
    const next = [
      ...notes,
      [Math.floor(player.current.currentTime), text.trim() || "书签"] as Cue,
    ].sort((a, b) => a[0] - b[0]);
    write(key + ".notes", next);
    save(next);
    type("");
  }
  function screenshot() {
    const v = player.current;
    if (!v?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    const a = document.createElement("a");
    a.download =
      lesson.name + "-" + timeText(v.currentTime).replaceAll(":", "-") + ".png";
    a.href = canvas.toDataURL();
    a.click();
  }
  return (
    <div className="stack">
      <div className="flow">
        <Select
          aria-label="播放速度"
          value={read("lecture.speed", 1)}
          onChange={(speed) => {
            if (player.current) player.current.playbackRate = speed;
            write("lecture.speed", speed);
          }}
          options={[0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => ({
            value,
            label: value + "×",
          }))}
        />
        <Button onClick={screenshot}>保存截图</Button>
        {document.pictureInPictureEnabled && (
          <Button
            onClick={() =>
              player.current
                ?.requestPictureInPicture()
                .catch(() => tell("当前窗口不支持画中画"))
            }
          >
            画中画
          </Button>
        )}
        <Segmented
          value={mode}
          options={["笔记", "字幕", "章节"]}
          onChange={(v) => {
            select(v);
            if (v !== "笔记") load();
          }}
        />
      </div>
      {mode === "字幕" && (
        <LectureLinks {...{ lesson, subs, current, player, set }} />
      )}
      {mode === "章节" && !busy && !error ? (
        <Chapters {...{ lesson, subs, player }} />
      ) : mode === "笔记" ? (
        <div className="flow">
          <Input
            className="grow"
            value={text}
            onChange={(e) => type(e.target.value)}
            onPressEnter={mark}
            placeholder="记录这一刻的重点"
          />
          <Button onClick={mark}>
            {text.trim() ? "保存笔记" : "添加书签"}
          </Button>
        </div>
      ) : (
        <div className="flow">
          <Checkbox checked={follow} onChange={(e) => track(e.target.checked)}>
            跟随播放
          </Checkbox>
          {!!subs.length && (
            <Checkbox
              checked={!!read(key + ".subs").length}
              onChange={(e) => {
                write(key + ".subs", e.target.checked ? subs : []);
                set([...subs]);
              }}
            >
              在本机保存字幕供搜索
            </Checkbox>
          )}
          {busy && "正在读取字幕…"}
          {error && (
            <Alert
              message={error}
              action={<Button onClick={load}>重试</Button>}
            />
          )}
        </div>
      )}
      {mode !== "章节" && !!(mode === "笔记" ? notes : subs).length && (
        <>
          <Input
            allowClear
            placeholder="搜索字幕或笔记"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div style={{ maxHeight: "24vh", overflowY: "auto" }}>
            {(mode === "笔记" ? notes : subs).map(
              ([time, label], i) =>
                label.toLowerCase().includes(query.toLowerCase()) && (
                  <button
                    key={i}
                    ref={mode === "字幕" && i === current ? focus : null}
                    className="resource"
                    aria-selected={mode === "字幕" && i === current}
                    onClick={() => {
                      if (player.current) player.current.currentTime = time;
                    }}
                  >
                    <small>{timeText(time)}</small>
                    <span>{label}</span>
                  </button>
                ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
