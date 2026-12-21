import CourseBackup from "../features/CourseBackup";
import { Revision } from "../features/StudyUpdates";
import {
  campus,
  modal,
  gradeCalc,
  jump,
  todo,
  dock,
} from "../features/workspace";
import { useState, useEffect } from "react";
import { Button, Tabs, Empty, Segmented } from "antd";
import { Link } from "react-router-dom";
import { useAppStore, set } from "../stores/useAppStore";
import { api } from "../api/endpoints";
import { Due, date, useData } from "./shared";
import CourseHome from "./CourseHome";
import FilesPage from "./FilesPage";
function Videos({ cid, course }: { cid?: string; course: string }) {
  const [tools, load] = useState<{ tool: string; label: string }[]>([]),
    [note, msg] = useState("");
  useEffect(() => {
    if (!cid) return;
    const c = new AbortController();
    msg("正在查找录屏…");
    api("videoTools", { cid }, c.signal)
      .then((list) => {
        load(list);
        msg(list.length ? "" : "本课未发布录屏入口");
      })
      .catch((e) => {
        if (!c.signal.aborted) msg(e.message);
      });
    return () => c.abort();
  }, [cid]);
  return (
    <section className="sheet">
      <h2>课程录屏</h2>
      {note}
      <div className="flow">
        {tools.map((t) => (
          <Button
            key={t.tool}
            onClick={() => campus("video/" + cid + "/" + t.tool)}
          >
            {t.label} ↗
          </Button>
        ))}
        <Button
          onClick={() => modal("school", { site: "video", courseName: course })}
        >
          选择课次批量下载
        </Button>
        <Button onClick={() => campus("recordings")}>官方录播空间 ↗</Button>
      </div>
    </section>
  );
}
export default function CourseDetailPage() {
  const { names, course } = useAppStore(),
    data = useData(),
    [state, filter] = useState("全部");
  const id = Object.keys(data.courses || {}).find(
    (k) => data.courses[k] === course,
  );
  const rows = Object.values(data.items).filter((x) => x.course === course);
  return (
    <>
      <div className="sheet">
        <h1>{course}</h1>
        <div className="flow">
          <Revision course={course} rows={rows} />
          <CourseBackup course={course} />
          <Button
            onClick={() =>
              modal("school", { site: "pan", courseName: course, courseId: id })
            }
          >
            课程云盘
          </Button>
          {id && (
            <a
              href={"https://oc.sjtu.edu.cn/courses/" + encodeURIComponent(id)}
              target="_blank"
              rel="noreferrer"
            >
              查看官方 Canvas ↗
            </a>
          )}
        </div>
      </div>
      <Tabs
        data-testid="course-tabs"
        className="courseTabs"
        animated={false}
        items={Object.entries({
          home: "概览",
          a: "作业",
          f: "课程资料",
          n: "公告",
          g: "成绩与反馈",
          v: "课程录屏",
        }).map(([key, label]) => {
          const list = rows.filter(
            (x) =>
              x.kind === key &&
              (x.kind !== "a" ||
                state === "全部" ||
                !!x.submitted === (state === "已提交")),
          );
          return {
            key,
            label,
            children:
              key === "home" ? (
                <CourseHome key={course} rows={rows} />
              ) : key === "f" ? (
                <FilesPage scope={course} />
              ) : key === "v" ? (
                <Videos course={course} cid={data.live ? id : undefined} />
              ) : (
                <section className="sheet">
                  {key === "g" && (
                    <Button onClick={() => gradeCalc(names.indexOf(course))}>
                      成绩规则与试算
                    </Button>
                  )}
                  {key === "a" && (
                    <Segmented
                      options={["全部", "未提交", "已提交"]}
                      value={state}
                      onChange={filter}
                    />
                  )}
                  {list.map((x) => (
                    <div className="resource" key={x.id}>
                      <span>
                        <Button
                          type="link"
                          onClick={() =>
                            x.kind === "n"
                              ? set({ drawer: { article: x.id } })
                              : jump(x.id)
                          }
                        >
                          {x.name}
                        </Button>
                        {x.kind === "g" ? (
                          <p>{x.body}</p>
                        ) : (
                          <small>
                            {x.kind === "a"
                              ? date(x.due)
                              : x.posted && date(x.posted)}
                          </small>
                        )}
                      </span>
                      {x.kind === "a" ? (
                        <Due x={x} />
                      ) : x.kind === "n" ? (
                        <Button onClick={() => todo(x.id)}>加入待办</Button>
                      ) : (
                        <Button
                          onClick={() =>
                            dock([x.id], "请分析老师的反馈，给出改进建议。")
                          }
                        >
                          AI 分析反馈
                        </Button>
                      )}
                    </div>
                  ))}
                  {!list.length && <Empty description={"暂无" + label} />}
                </section>
              ),
          };
        })}
      />
    </>
  );
}
