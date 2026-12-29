import type { SchoolRow } from "../api/endpoints";
import type { Lesson } from "./Chapters";
type History = Lesson & { angle: number; time: number; duration: number };
import { SecondAngle } from "./Chapters";
import LectureTools from "./LectureTools";
import { useState, useEffect, useRef } from "react";
import { Modal, Button, Select, Spin, Alert, Checkbox } from "antd";
import { PlayCircle } from "lucide-react";
import { api } from "../api/endpoints";
import { read, write, modal } from "./workspace";
import {
  PDFReader,
  Reader,
  Media,
  Photo,
} from "../components/common/QuickLookModal";
import FileTypeIcon from "../components/common/FileTypeIcon";

function useOverlayEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [open, close]);
}
export const pan = (
  op: string,
  data: Record<string, unknown> = {},
  signal?: AbortSignal,
) => api("school", { site: "pan", op, ...data }, signal);
const photo = /\.(png|jpe?g|webp|gif)$/i,
  movie = /\.(mp4|webm|mov|m4v|ogv)$/i;
export function Thumb({ row }: { row: SchoolRow }) {
  const [url, set] = useState<string | null>(null),
    ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!photo.test(row.name) && !movie.test(row.name)) return;
    const c = new AbortController();
    const obs = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      obs.disconnect();
      pan("media", { path: row.id }, c.signal)
        .then((r) => set(r.url))
        .catch(() => {});
    });
    if (ref.current) obs.observe(ref.current);
    return () => {
      obs.disconnect();
      c.abort();
    };
  }, [row]);
  return (
    <span className="cloudThumb" ref={ref}>
      {!url ? (
        <FileTypeIcon name={row.name} />
      ) : movie.test(row.name) ? (
        <video
          muted
          preload="metadata"
          src={url + "#t=0.2"}
          onError={() => set(null)}
        />
      ) : (
        <img loading="lazy" src={url} alt="" onError={() => set(null)} />
      )}
    </span>
  );
}

export function CloudPreview({
  row,
  close,
  download,
  space,
}: {
  row: SchoolRow;
  close: () => void;
  download: (files: SchoolRow[]) => void;
  space: string;
}) {
  useOverlayEscape(true, close);
  const [url, set] = useState<string | null>(null),
    [error, fail] = useState("");
  const [reading, openReader] = useState(false),
    [page, turn] = useState(1);
  const inline =
    photo.test(row.name) ||
    movie.test(row.name) ||
    /\.(pdf|mp3|ogg|wav|m4a)$/i.test(row.name);
  useEffect(() => {
    if (!inline) return;
    const c = new AbortController();
    pan("media", { path: row.id }, c.signal)
      .then((r) => set(r.url))
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [row]);
  return (
    <Modal
      open
      centered
      width="86vw"
      zIndex={1100}
      title={row.name}
      onCancel={close}
      footer={
        <>
          {url && /\.pdf$/i.test(row.name) && (
            <Button type="primary" onClick={() => openReader(!reading)}>
              {reading ? "返回原件" : "分页阅读与搜索"}
            </Button>
          )}
          <Button onClick={() => download([row])}>下载原件</Button>
        </>
      }
    >
      <div id="fileBody" data-campus-overlay="preview">
        {!inline ? (
          <Reader cloud id={row.id} name={row.name} page={1} />
        ) : error ? (
          <Alert type="error" message={error} />
        ) : !url ? (
          <Spin />
        ) : photo.test(row.name) ? (
          <Photo url={url} />
        ) : /\.pdf$/i.test(row.name) ? (
          reading ? (
            <div style={{ height: "100%", overflow: "auto" }}>
              <PDFReader
                id={"pan-" + url.split("/").pop()}
                page={page}
                turn={turn}
              />
            </div>
          ) : (
            <iframe src={url} title="云盘 PDF 预览" />
          )
        ) : (
          <Media id={"pan." + space + "." + row.id} url={url} />
        )}
      </div>
    </Modal>
  );
}
export const timeText = (t: number) =>
  [Math.floor(t / 3600), Math.floor((t % 3600) / 60), Math.floor(t % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
export const historyList = () => read<History[]>("lecture.history", []);
export function PlayLesson({
  lesson: initial,
  playlist = [],
  onProgress,
  startAt,
}: {
  lesson: Lesson;
  playlist?: Lesson[];
  onProgress?: () => void;
  startAt?: number;
}) {
  const [index, move] = useState(0),
    [auto, enable] = useState(() => read("lecture.auto", false));
  const [open, show] = useState(false);
  const upcoming = open
    ? playlist.slice(playlist.findIndex((v) => v.id === initial.id) + 1)
    : [];
  const lesson = upcoming[index - 1] || initial;
  const [urls, set] = useState<string[]>([]),
    [error, fail] = useState(""),
    [angle, pick] = useState(0),
    [dual, pair] = useState(false);
  useOverlayEscape(open, () => {
    show(false);
    onProgress?.();
  });
  const past = historyList().find((x) => x.id === lesson.id);
  const position = useRef(past?.time || 0);
  const player = useRef<HTMLVideoElement>(null);
  const [second, tick] = useState(0);
  function save(v: HTMLVideoElement) {
    if (!Number.isFinite(v.duration) || (v.currentTime < 1 && !v.ended)) return;
    position.current = v.ended ? 0 : v.currentTime;
    const record = {
      id: lesson.id,
      name: lesson.name,
      time: position.current,
      duration: v.duration,
      angle,
    };
    write(
      "lecture.history",
      [record, ...historyList().filter((r) => r.id !== lesson.id)].slice(0, 30),
    );
  }
  useEffect(() => {
    if (startAt != null || index > 0) void play();
  }, [index]);
  useEffect(() => {
    if (!open && index) move(0);
  }, [open]);
  async function play() {
    if (!index) enable(read("lecture.auto", false));
    position.current = startAt ?? past?.time ?? 0;
    tick(Math.floor(position.current));
    show(true);
    fail("");
    set([]);
    try {
      const r = await api("school", {
        site: "video",
        op: "watch",
        id: lesson.id,
      });
      const preferred = past?.angle ?? read("lecture.angle", 0);
      pick(preferred < r.urls.length ? preferred : 0);
      set(r.urls);
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      fail(e.message);
    }
  }
  return (
    <>
      {startAt == null && (
        <Button icon={<PlayCircle size={16} />} onClick={play}>
          {past?.time ? "继续 " + timeText(past.time) : past ? "重播" : "播放"}
        </Button>
      )}
      {open && (
        <Modal
          open
          centered
          width="84vw"
          title={lesson.name}
          zIndex={startAt == null ? 1100 : 1140}
          footer={null}
          onCancel={() => {
            show(false);
            onProgress?.();
          }}
        >
          <div data-campus-overlay="recording" className="stack">
            {error ? (
              <Alert
                message={error}
                type="error"
                action={
                  <Button
                    onClick={() => {
                      show(false);
                      modal("school", { site: "video" });
                    }}
                  >
                    打开录播资料库
                  </Button>
                }
              />
            ) : urls.length ? (
              <>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      dual && urls.length > 1 ? "1fr 1fr" : "1fr",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <video
                    key={angle}
                    ref={player}
                    style={{
                      width: "100%",
                      maxHeight: "44vh",
                      background: "var(--bg-elevated)",
                    }}
                    controls
                    autoPlay
                    playsInline
                    src={urls[angle]}
                    onLoadedMetadata={(e) => {
                      e.currentTarget.volume = read("lecture.volume", 1);
                      e.currentTarget.playbackRate = read("lecture.speed", 1);
                      e.currentTarget.currentTime = position.current;
                    }}
                    onTimeUpdate={(e) => {
                      tick(Math.floor(e.currentTarget.currentTime));
                      if (
                        Math.floor(e.currentTarget.currentTime) !==
                        Math.floor(position.current)
                      )
                        save(e.currentTarget);
                    }}
                    onPause={(e) => save(e.currentTarget)}
                    onVolumeChange={(e) =>
                      write("lecture.volume", e.currentTarget.volume)
                    }
                    onEnded={(e) => {
                      save(e.currentTarget);
                      if (auto && upcoming[index]) move(index + 1);
                    }}
                    onError={() => fail("无法播放，请重新登录录播空间后重试。")}
                  />
                  {dual && urls.length > 1 && (
                    <SecondAngle
                      key={"second" + angle}
                      player={player}
                      src={urls[(angle + 1) % urls.length]}
                    />
                  )}
                </div>
                {upcoming[index] && (
                  <Checkbox
                    checked={auto}
                    onChange={(e) => {
                      enable(e.target.checked);
                      write("lecture.auto", e.target.checked);
                    }}
                  >
                    自动连播 · 下一节：{upcoming[index].name}
                  </Checkbox>
                )}
                <LectureTools
                  key={lesson.id}
                  lesson={lesson}
                  player={player}
                  position={second}
                />
                {urls.length > 1 && (
                  <div className="flow">
                    <Button aria-pressed={dual} onClick={() => pair(!dual)}>
                      {dual ? "单机位" : "双机位"}
                    </Button>
                    <Select
                      aria-label="切换机位"
                      value={angle}
                      onChange={(n) => {
                        write("lecture.angle", n);
                        pick(n);
                      }}
                      options={urls.map((_, i) => ({
                        value: i,
                        label: "机位 " + (i + 1),
                      }))}
                    />
                  </div>
                )}
              </>
            ) : (
              <Spin />
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
