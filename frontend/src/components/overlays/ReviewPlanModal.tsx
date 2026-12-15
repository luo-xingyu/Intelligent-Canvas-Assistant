import { Modal, Form, Input } from "antd";
import { useAppStore } from "../../stores/useAppStore";
export default function ReviewPlanModal({
  ids,
  close,
}: {
  ids: string[];
  close: () => void;
}) {
  const source = useAppStore((s) => s.snapshot?.items[ids[0]]);
  const course = source?.course || "复习";
  const [form] = Form.useForm();
  return (
    <Modal
      open
      title={"安排复习 · " + course}
      data-testid="review-plan"
      onCancel={close}
      onOk={() => form.submit()}
      okText="加入本机日历"
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(values) => {
          study.calendar(
            [0, 1, 2].map((i) => ({
              name: course + " · " + values["name" + i],
              due: values["date" + i],
              local: Date.now() + i,
              course,
              refs: ids,
            })),
          );
          close();
        }}
      >
        {[1, 3, 7].map((n, i) => {
          const d = new Date();
          d.setDate(d.getDate() + n);
          d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
          return (
            <div key={n}>
              <Form.Item
                label={"第 " + (i + 1) + " 次"}
                name={"date" + i}
                initialValue={d.toISOString().slice(0, 10) + "T19:00"}
                rules={[{ required: true }]}
              >
                <Input data-testid={"review-date-" + i} type="datetime-local" />
              </Form.Item>
              <Form.Item
                name={"name" + i}
                initialValue={
                  [
                    source?.name || "阅读材料",
                    "完成练习并核对易错点",
                    "回顾笔记并自测",
                  ][i]
                }
                rules={[{ required: true, whitespace: true }]}
              >
                <Input data-testid={"review-name-" + i} />
              </Form.Item>
            </div>
          );
        })}
      </Form>
    </Modal>
  );
}
