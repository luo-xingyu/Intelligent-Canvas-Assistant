import { SecondAngle } from "./Chapters";
import LectureTools from "./LectureTools";
import { useState, useEffect, useRef } from "react";
import { Modal, Button, Select, Spin, Alert } from "antd";
import { PlayCircle } from "lucide-react";
import { api } from "../api/endpoints";
import { read, write, modal } from "./workspace";
import { Reader, Media, Photo } from "../components/common/QuickLookModal";
import FileTypeIcon from "../components/common/FileTypeIcon";

function useOverlayEscape(open, close) {
  useEffect(() => {
    if (!open) return;
    function escape(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [open, close]);
}
export const pan = (op, data = {}, signal) =>
  api("school", { site: "pan", op, ...data }, signal);
const photo = /\.(png|jpe?g|webp|gif)$/i,
  movie = /\.(mp4|webm|mov|m4v|ogv)$/i;
export function Thumb({ row }) {
  const [url, set] = useState(),
    ref = useRef(null);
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
    obs.observe(ref.current);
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

export function CloudPreview({ row, close, download, space }) {
  useOverlayEscape(true, close);
  const [url, set] = useState(),
    [error, fail] = useState("");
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
      zIndex={startAt == null ? 1100 : 1140}
      title={row.name}
      onCancel={close}
      footer={<Button onClick={() => download([row])}>下载原件</Button>}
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
          <iframe src={url} title="云盘 PDF 预览" />
        ) : (
          <Media id={"pan." + space + "." + row.id} url={url} />
        )}
      </div>
    </Modal>
  );
}
export const timeText = (t) =>
  [Math.floor(t / 3600), Math.floor((t % 3600) / 60), Math.floor(t % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
export const historyList = () => read("lecture.history", []);
export function PlayLesson({ lesson, onProgress, startAt }) {
  const [open, show] = useState(false),
    [urls, set] = useState([]),
    [error, fail] = useState(""),
    [angle, pick] = useState(0),
    [dual, pair] = useState(false);
  useOverlayEscape(open, () => {
    show(false);
    onProgress?.();
  });
  const past = historyList().find((x) => x.id === lesson.id);
  const position = useRef(past?.time || 0);
  const player = useRef(null);
  const [second, tick] = useState(0);
  function save(v) {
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
    if (startAt != null) void play();
  }, []);
  async function play() {
    position.current = startAt ?? past?.time ?? 0;
    show(true);
    fail("");
    set([]);
    try {
      const r = await api("school", {
        site: "video",
        op: "watch",
        id: lesson.id,
      });
      pick(past?.angle < r.urls.length ? past.angle : 0);
      set(r.urls);
    } catch (e) {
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
                    style={{ width: "100%", maxHeight: "52vh" }}
                    controls
                    autoPlay
                    playsInline
                    src={urls[angle]}
                    onLoadedMetadata={(e) => {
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
                    onEnded={(e) => save(e.currentTarget)}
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
                <LectureTools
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
                      onChange={pick}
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
