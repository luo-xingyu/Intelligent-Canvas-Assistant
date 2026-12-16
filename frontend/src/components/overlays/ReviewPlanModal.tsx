import { study } from "../../features/workspace";
import { Modal, Form, DatePicker, Input, Button } from "antd";
import { Plus, Trash2 } from "lucide-react";
import dayjs from "dayjs";
import { useAppStore } from "../../stores/useAppStore";
export default function ReviewPlanModal({
  ids,
  close,
}: {
  ids: string[];
  close: (saved?: boolean) => void;
}) {
  const source = useAppStore((s) => s.snapshot?.items[ids[0]]),
    course = source?.course || "复习";
  const [form] = Form.useForm();
  return (
    <Modal
      width={670}
      open
      title={"安排复习 · " + course}
      onCancel={() => close()}
      data-testid="review-plan"
      onOk={() => form.submit()}
      okText="加入学习日历"
      cancelText="取消"
    >
      <p>调整复习时间与任务，保存后可在本机日历重新打开所选资料。</p>
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          rows: [1, 3, 7].map((n, i) => ({
            due: dayjs().add(n, "day").hour(19).minute(0),
            name: [
              source?.name || "阅读材料",
              "完成练习并核对易错点",
              "回顾笔记并自测",
            ][i],
          })),
        }}
        onFinish={({ rows }) => {
          study.calendar(
            rows.map((x: { name: string; due: dayjs.Dayjs }, i: number) => ({
              name: course + " · " + x.name,
              due: x.due.format("YYYY-MM-DDTHH:mm"),
              course,
              refs: ids,
              local: Date.now() + i,
            })),
          );
          close(true);
        }}
      >
        <Form.List name="rows">
          {(fields, { add, remove }) => (
            <>
              {fields.map(({ key, name }, i) => (
                <section className="round" key={key}>
                  <div className="flow between">
                    <b>
                      第 {i + 1} 次复习{" "}
                      {["· 次日巩固", "· 3 日强化", "· 7 日复盘"][key]}
                    </b>
                    <Button
                      type="text"
                      danger
                      disabled={fields.length === 1}
                      title="删除轮次"
                      icon={<Trash2 />}
                      onClick={() => remove(name)}
                    />
                  </div>
                  <div className="roundFields">
                    <Form.Item
                      name={[name, "due"]}
                      label="复习时间"
                      rules={[{ required: true }]}
                    >
                      <DatePicker
                        data-testid={"review-date-" + i}
                        showTime={{ format: "HH:mm" }}
                        format="YYYY-MM-DD HH:mm"
                      />
                    </Form.Item>
                    <Form.Item
                      label="复习内容"
                      name={[name, "name"]}
                      rules={[{ required: true, whitespace: true }]}
                    >
                      <Input data-testid={"review-name-" + i} />
                    </Form.Item>
                  </div>
                </section>
              ))}
              <Button
                icon={<Plus />}
                data-testid="add-round"
                onClick={() =>
                  add({
                    due: dayjs()
                      .add(fields.length * 3 + 1, "day")
                      .hour(19)
                      .minute(0),
                  })
                }
              >
                增加轮次
              </Button>
            </>
          )}
        </Form.List>
      </Form>
    </Modal>
  );
}
