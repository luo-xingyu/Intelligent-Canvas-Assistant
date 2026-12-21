import CourseBackup from "../features/CourseBackup";
import { enterCourse, review, gradeCalc } from "../features/workspace";
import { useState } from "react";
import { Star, Ellipsis } from "lucide-react";
import { Button, Empty, Input, Dropdown, Segmented, Modal } from "antd";
import { courseColor, useData, pref, useProfile } from "./shared";
import { useAppStore } from "../stores/useAppStore";
export default function CoursesPage({
  compact = false,
}: {
  compact?: boolean;
}) {
  const names = useAppStore((s) => s.names),
    data = useData();
  type Style = {
    alias?: string;
    pin?: boolean;
    color?: string;
    group?: string;
  };
  const key = useProfile() + "courseStyles";
  const [styles, setStyles] = useState(() =>
    pref<Record<string, Style>>(key, {}),
  );
  const [group, filter] = useState("在学"),
    [q, search] = useState("");
  const [edit, customize] = useState<{ name: string; style: Style }>();
  function save(name: string, values: Style) {
    const next = { ...styles, [name]: { ...styles[name], ...values } };
    localStorage.setItem(key, JSON.stringify(next));
    setStyles(next);
  }
  const visible = names
    .map((name, i) => ({ name, i, style: styles[name] || {} }))
    .filter(
      ({ name, style }) =>
        (style.group || "在学") === (compact ? "在学" : group) &&
        [name, style.alias].some((t) =>
          t?.toLowerCase().includes(q.trim().toLowerCase()),
        ),
    )
    .sort((a, b) => Number(!!b.style.pin) - Number(!!a.style.pin));
  return (
    <>
      {!compact && (
        <div className="flow" style={{ marginBottom: 16 }}>
          <CourseBackup />
          <Segmented
            options={["在学", "已归档", "已隐藏"]}
            value={group}
            onChange={filter}
          />
          <Input
            allowClear
            style={{ width: 260 }}
            placeholder="搜索课程名或简称"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </div>
      )}
      {edit && (
        <Modal
          open
          title="自定义课程"
          onCancel={() => customize(undefined)}
          onOk={() => {
            save(edit.name, edit.style);
            customize(undefined);
          }}
        >
          <div className="stack">
            <small>{edit.name}</small>
            <Input
              placeholder="课程简称"
              maxLength={32}
              value={edit.style.alias}
              onChange={(e) =>
                customize({
                  ...edit,
                  style: { ...edit.style, alias: e.target.value },
                })
              }
            />
            <label>
              课程颜色{" "}
              <input
                type="color"
                value={edit.style.color || "#237b77"}
                onChange={(e) =>
                  customize({
                    ...edit,
                    style: { ...edit.style, color: e.target.value },
                  })
                }
              />
            </label>
            <Button
              onClick={() =>
                customize({ ...edit, style: { color: undefined, alias: "" } })
              }
            >
              恢复原名与颜色
            </Button>
          </div>
        </Modal>
      )}
      <div className={compact ? "sheet" : "courseCards"}>
        {(compact ? visible.slice(0, 6) : visible).map(({ name, i, style }) => {
          const list = Object.values(data.items).filter(
            (x) => x.course === name,
          );
          const counts =
            list.filter((x) => x.kind === "a" && !x.submitted).length +
            " 项待交 · " +
            list.filter((x) => x.kind === "f").length +
            " 份资料 · " +
            list.filter((x) => x.kind === "g").length +
            " 项成绩";
          const color = style.color || courseColor(name);
          return compact ? (
            <button
              key={name}
              className="resource"
              data-testid={"course-" + i}
              onClick={() => enterCourse(i)}
            >
              <span className="monogram" style={{ color }}>
                {(style.alias || name).slice(0, 2)}
              </span>
              <span>
                <b>{style.alias || name}</b>
                <small>{counts}</small>
              </span>
            </button>
          ) : (
            <section
              key={name}
              className="sheet"
              style={{ borderTop: "5px solid " + color }}
            >
              <h2>
                <span style={{ overflowWrap: "anywhere" }} title={name}>
                  {style.alias || name}
                </span>
                <div style={{ display: "flex" }}>
                  <Button
                    type="text"
                    aria-label={style.pin ? "取消置顶" : "置顶课程"}
                    aria-pressed={!!style.pin}
                    icon={
                      <Star
                        size={16}
                        fill={style.pin ? "currentColor" : "none"}
                      />
                    }
                    onClick={() => save(name, { pin: !style.pin })}
                  />
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: [
                        { key: "edit", label: "修改简称与颜色" },
                        ...["在学", "已归档", "已隐藏"]
                          .filter((g) => g !== group)
                          .map((g) => ({
                            key: g,
                            label:
                              g === "在学"
                                ? "恢复到在学"
                                : g === "已归档"
                                  ? "归档课程"
                                  : "隐藏课程",
                          })),
                      ],
                      onClick: ({ key }) =>
                        key === "edit"
                          ? customize({ name, style })
                          : save(name, { group: key }),
                    }}
                  >
                    <Button
                      type="text"
                      aria-label="课程选项"
                      icon={<Ellipsis size={18} />}
                    />
                  </Dropdown>
                </div>
              </h2>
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
        {!visible.length && (
          <Empty description={q ? "没有匹配的课程" : "暂无课程"} />
        )}
      </div>
    </>
  );
}
