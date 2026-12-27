import { useState, useEffect, useRef } from "react";
import { Button, Alert } from "antd";
import { api } from "../api/endpoints";
import { read, write } from "./workspace";
import { timeText } from "./CampusPreview";
export type Cue = [number, string];
export type Lesson = { id: string; name: string };
type Chapter = [number, string, string];
type Player = React.RefObject<HTMLVideoElement>;
export function Chapters({
  lesson,
  subs,
  player,
}: {
  lesson: Lesson;
  subs: Cue[];
  player: Player;
}) {
  const key = "lecture." + lesson.id + ".chapters";
  const [rows, set] = useState<Chapter[]>(() => read<Chapter[]>(key)),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function generate() {
    wait(true);
    fail("");
    try {
      const r = await api("studyAid", { op: "chapters", cues: subs });
      write(key, r.rows);
      set(r.rows as Chapter[]);
    } catch (e) {
      fail(e instanceof Error ? e.message : "生成章节失败");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="stack">
      <div className="flow">
        <Button loading={busy} disabled={!subs.length} onClick={generate}>
          {busy
            ? "正在整理重点…"
            : rows.length
              ? "重新生成章节"
              : "生成 AI 章节"}
        </Button>
        <small>将字幕片段发送给已配置的模型，点击章节回看。</small>
      </div>
      {error && <Alert type="warning" message={error} />}
      <div style={{ maxHeight: "23vh", overflowY: "auto" }}>
        {rows.map(([t, title, point]) => (
          <button
            key={t}
            className="resource"
            onClick={() => {
              if (player.current) player.current.currentTime = t;
            }}
          >
            <span>{timeText(t)}</span>
            <span>
              <strong>{title}</strong>
              <small>{point}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
export function SecondAngle({ src, player }: { src: string; player: Player }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    const a = player.current,
      b = ref.current;
    if (!a || !b) return;
    const sync = () => {
      if (!b.readyState) return;
      if (Math.abs(a.currentTime - b.currentTime) > 0.65)
        b.currentTime = a.currentTime;
      b.playbackRate = a.playbackRate;
      if (a.paused || a.seeking) b.pause();
      else if (b.paused)
        b.play().catch((e) => {
          if (e.name !== "AbortError") fail(true);
        });
    };
    const events = [
      "play",
      "pause",
      "timeupdate",
      "seeked",
      "ratechange",
      "seeking",
    ];
    events.forEach((k) => a.addEventListener(k, sync));
    b.addEventListener("loadedmetadata", sync);
    sync();
    return () => {
      events.forEach((k) => a.removeEventListener(k, sync));
      b.removeEventListener("loadedmetadata", sync);
    };
  }, [src]);
  return (
    <div>
      {error && <Alert message="第二机位暂不可用，请切换机位" />}
      <video
        ref={ref}
        src={src}
        muted
        playsInline
        onError={() => fail(true)}
        style={{ width: "100%", maxHeight: "52vh" }}
      />
    </div>
  );
}
