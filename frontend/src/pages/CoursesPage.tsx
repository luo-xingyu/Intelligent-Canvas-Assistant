import { BookOpen, ChevronRight } from "lucide-react";
import { useAppStore } from "../stores/useAppStore";
import { Empty } from "antd";
export default function CoursesPage() {
  const { snapshot, names } = useAppStore();
  return (
    <div className="sheet">
      {names.map((name, i) => {
        const items = Object.values(snapshot!.items).filter(
          (x) => x.course === name,
        );
        return (
          <button
            className="resource"
            key={name}
            data-testid={"course-" + i}
            onClick={() => enterCourse(i)}
          >
            <BookOpen />
            <span>
              <b>{name}</b>
              <small>
                {items.filter((x) => x.kind === "a" && !x.submitted).length}{" "}
                项待交 · {items.filter((x) => x.kind === "f").length} 份资料
              </small>
            </span>
            <ChevronRight />
          </button>
        );
      })}
      {!names.length && <Empty description="暂无课程" />}
    </div>
  );
}
