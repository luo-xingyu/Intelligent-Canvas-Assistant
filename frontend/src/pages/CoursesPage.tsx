import { enterCourse, review, gradeCalc } from "../features/workspace";
import { Button, Empty } from "antd";
import { courseColor, useData } from "./shared";
import { useAppStore } from "../stores/useAppStore";
export default function CoursesPage({
  compact = false,
}: {
  compact?: boolean;
}) {
  const names = useAppStore((s) => s.names),
    data = useData();
  return (
    <div className={compact ? "sheet" : "courseCards"}>
      {names.map((name, i) => {
        const list = Object.values(data.items).filter((x) => x.course === name);
        const counts =
          list.filter((x) => x.kind === "a" && !x.submitted).length +
          " 项待交 · " +
          list.filter((x) => x.kind === "f").length +
          " 份资料 · " +
          list.filter((x) => x.kind === "g").length +
          " 项成绩";
        const color = courseColor(name);
        return compact ? (
          <button
            key={name}
            className="resource"
            data-testid={"course-" + i}
            onClick={() => enterCourse(i)}
          >
            <span className="monogram" style={{ color }}>
              {name[0]}
            </span>
            <span>
              <b>{name}</b>
              <small>{counts}</small>
            </span>
          </button>
        ) : (
          <section
            key={name}
            className="sheet"
            style={{ borderTop: "5px solid " + color }}
          >
            <h2>{name}</h2>
            <small>{counts}</small>
            <div className="flow filterRow">
              <Button
                data-testid={"course-" + i}
                type="primary"
                onClick={() => enterCourse(i)}
              >
                进入课程
              </Button>
              <Button onClick={() => review(name)}>复习助手</Button>
              <Button onClick={() => gradeCalc(i)}>成绩试算</Button>
            </div>
          </section>
        );
      })}
      {!names.length && <Empty description="暂无课程" />}
    </div>
  );
}
