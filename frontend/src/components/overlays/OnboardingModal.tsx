import { connections, syncSettings } from "../../features/workspace";
import { Modal, Steps, Button } from "antd";
import { useState } from "react";
import { set, useAppStore } from "../../stores/useAppStore";
export default function OnboardingModal() {
  const open = useAppStore((s) => s.welcome),
    [i, step] = useState(0);
  const steps = ["连接 Canvas", "配置模型", "设置提醒", "开始学习"];
  function close() {
    localStorage.onboardingComplete = "1";
    set({ welcome: false });
    step(0);
  }
  if (!open) return null;
  return (
    <Modal
      title="欢迎使用知课"
      open
      width={600}
      data-testid="onboarding"
      onCancel={close}
      footer={
        <>
          <Button data-testid="skip" onClick={close}>
            稍后设置
          </Button>
          {i > 0 && <Button onClick={() => step(i - 1)}>上一步</Button>}
          <Button
            data-testid="next"
            type="primary"
            onClick={() => (i === 3 ? close() : step(i + 1))}
          >
            {i === 3 ? "进入知课" : "下一步"}
          </Button>
        </>
      }
    >
      <Steps
        current={i}
        size="small"
        items={steps.map((title) => ({ title }))}
      />
      <p>
        {
          [
            "连接后即可同步作业、公告和课程资料。",
            "选择校内模型或其他兼容服务，也可先使用本地规则。",
            "选择同步频率和后台提醒方式。",
            "按 Ctrl K 查找课程、资料和作业。",
          ][i]
        }
      </p>
      {i < 3 && (
        <Button
          data-testid="configure"
          onClick={() => {
            [() => connections(), () => connections("ai"), syncSettings][i]();
          }}
        >
          {steps[i]}
        </Button>
      )}
    </Modal>
  );
}
