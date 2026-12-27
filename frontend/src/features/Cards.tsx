import type { Material } from "../types/canvas";
export type CardSource = {
  file?: string;
  lesson?: string;
  loc?: number | string;
  name: string;
  text: string;
};
export type Card = {
  id: string;
  q: string;
  a: string;
  wrong?: boolean;
  due?: number;
  reviews?: number;
  source?: CardSource;
};
import { ExamPractice } from "./ExamPractice";
import { gradeCard, anki } from "./repetition";
import { useState, useEffect } from "react";
import { Button, Alert, Select, Input, Popconfirm, Segmented } from "antd";
import { historyList, PlayLesson } from "./CampusPreview";
import { read, write, previewFile } from "./workspace";
import { api } from "../api/endpoints";
export default function Cards({
  course,
  files,
  close,
}: {
  course: string;
  files: Material[];
  close: () => void;
}) {
  const key = "cards." + course;
  const [deck, set] = useState(() => read<Card[]>(key)),
    [mode, filter] = useState("全部"),
    [open, flip] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [ids, pick] = useState<string[]>([]),
    [videos, choose] = useState<string[]>([]),
    [q, question] = useState(""),
    [a, answer] = useState(""),
    [at, seek] = useState<CardSource | null>(null);
  const lessons = historyList()
    .map((x) => {
      const k = "lecture." + x.id;
      const notes = read(k + ".notes");
      const chapters = read<[number, string, string][]>(k + ".chapters").map(
        ([t, title, text]) => [t, title + " " + text],
      );
      const subs = read(k + ".subs");
      const stride = Math.ceil(subs.length / 5) || 1;
      return {
        ...x,
        rows: [
          ...notes.slice(0, 3),
          ...chapters.slice(0, 3),
          ...subs.filter((_, i) => !(i % stride)),
        ],
      };
    })
    .filter((x) => x.rows.length);
  const [now, clock] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => clock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const due = deck.filter((x) => !x.due || x.due <= now);
  const visible =
    mode === "到期" ? due : deck.filter((x) => mode !== "错题" || x.wrong);
  function exportDeck() {
    const url = URL.createObjectURL(
      new Blob([anki(deck)], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = course + "-Anki.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const card = visible[0];
  function save(rows: Card[]) {
    write(key, rows);
    set(rows);
    flip(false);
  }
  function add(rows: Omit<Card, "id">[]) {
    save([...rows.map((x) => ({ ...x, id: crypto.randomUUID() })), ...deck]);
    filter("全部");
  }
  async function make() {
    wait(true);
    fail("");
    try {
      const r = await api("studyAid", {
        op: "cards",
        ids,
        lessons: lessons.filter((x) => videos.includes(x.id)),
      });
      add(r.cards as Card[]);
    } catch (cause) {
      const e = cause instanceof Error ? cause : Error(String(cause));
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function rate(wrong: boolean) {
    save([...deck.filter((x) => x.id !== card.id), gradeCard(card, wrong)]);
  }
  return (
    <details className="rule">
      <summary>自测与错题 · {deck.length} 张卡片</summary>
      {!!deck.length && <ExamPractice deck={deck} save={save} />}
      <div className="stack">
        <Select
          mode="multiple"
          maxCount={6}
          maxTagCount={1}
          placeholder="选择课件（最多 6 份）"
          value={ids}
          onChange={pick}
          options={files.map((x) => ({ label: x.name, value: x.id }))}
          optionFilterProp="label"
        />
        <Select
          mode="multiple"
          maxCount={4}
          maxTagCount={1}
          placeholder="加入最近录屏的笔记、章节或已保存字幕"
          value={videos}
          onChange={choose}
          options={lessons.map((x) => ({ label: x.name, value: x.id }))}
          notFoundContent="先在播放器记笔记、生成章节或保存字幕"
        />
        <Button
          loading={busy}
          disabled={!ids.length && !videos.length}
          onClick={make}
        >
          {busy ? "正在整理材料，生成自测题…" : "用所选材料生成卡片"}
        </Button>
        {error && <Alert type="warning" message={error} />}
        <details>
          <summary>自己添加一道题</summary>
          <div className="stack">
            <Input
              placeholder="问题"
              value={q}
              onChange={(e) => question(e.target.value)}
            />
            <Input.TextArea
              placeholder="答案"
              value={a}
              onChange={(e) => answer(e.target.value)}
            />
            <Button
              disabled={!q.trim() || !a.trim()}
              onClick={() => {
                add([{ q, a }]);
                question("");
                answer("");
              }}
            >
              加入卡片
            </Button>
          </div>
        </details>
        {deck.length > 0 && (
          <>
            <div className="flow">
              <Segmented
                options={["全部", "到期", "错题"]}
                value={mode}
                onChange={(m) => {
                  filter(m);
                  flip(false);
                }}
              />
              <Button onClick={exportDeck}>导出 Anki</Button>
            </div>
            <small>
              待复习 {due.length} 张 · 没掌握的 10
              分钟后重看，掌握后间隔逐次延长。
            </small>
            {!card ? (
              <small>{mode === "到期" ? "本轮已完成" : "暂无错题"}</small>
            ) : (
              <>
                <strong>{card.q}</strong>
                {!open ? (
                  <Button onClick={() => flip(true)}>查看答案</Button>
                ) : (
                  <>
                    <div
                      style={{
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {card.a}
                    </div>
                    {card.source && (
                      <details>
                        <summary>出处 · {card.source.name}</summary>
                        <blockquote>{card.source.text}</blockquote>
                        {card.source.file ? (
                          <Button
                            onClick={() => {
                              if (!card.source?.file) return;
                              close();
                              previewFile(
                                card.source.file,
                                Number(
                                  String(card.source.loc).match(/\d+/)?.[0] ||
                                    1,
                                ),
                              );
                            }}
                          >
                            查看原文
                          </Button>
                        ) : (
                          <Button onClick={() => seek(card.source ?? null)}>
                            回看录屏
                          </Button>
                        )}
                      </details>
                    )}
                    <div className="flow">
                      <Button onClick={() => rate(true)}>
                        没掌握，加入错题
                      </Button>
                      <Button type="primary" onClick={() => rate(false)}>
                        已掌握
                      </Button>
                    </div>
                  </>
                )}
                <Popconfirm
                  title="删除这张卡片？"
                  onConfirm={() => save(deck.filter((x) => x.id !== card.id))}
                >
                  <Button type="text">删除卡片</Button>
                </Popconfirm>
              </>
            )}
          </>
        )}
        {at && (
          <PlayLesson
            key={at.lesson + ":" + at.loc}
            lesson={{ name: at.name, id: at.lesson ?? "" }}
            startAt={Number(at.loc)}
            onProgress={() => seek(null)}
          />
        )}
      </div>
    </details>
  );
}
