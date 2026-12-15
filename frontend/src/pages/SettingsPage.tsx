import { ColorPicker, Segmented, Switch, Button } from "antd";
import { Check, ChevronRight, BookOpen, Clock3 } from "lucide-react";
import { presets } from "../theme/presets";
import {
  useThemeStore,
  change,
  type Appearance,
} from "../stores/useThemeStore";
import { set } from "../stores/useAppStore";
import type { Snapshot } from "../types/canvas";
export default function SettingsPage({ data }: { data: Snapshot }) {
  const a = useThemeStore();
  const actions: [string, string, () => void][] = [
    ["Canvas 账号", data.live ? "已连接" : "演示模式", () => connections()],
    ["AI 模型", data.model, () => connections("ai")],
    ["外部助手", "Codex CLI 与 MCP", agentSetup],
    ["云盘与存储", "下载目录与增量同步", storagePanel],
    ["同步与提醒", "后台常驻与系统自启", syncSettings],
    ["技能与任务", "自动化与定时执行", taskCenter],
    ["数据与隐私", "模型使用范围", privacy],
    ["配置向导", "重新设置", () => set({ welcome: true })],
  ];
  return (
    <div className="split">
      <div className="sheet">
        <h2>外观</h2>
        <div className="preference">
          <b>主题模式</b>
          <Segmented
            data-testid="theme-mode"
            value={a.mode}
            options={[
              { label: "浅色", value: "light" },
              { label: "深色", value: "dark" },
              { label: "跟随系统", value: "system" },
            ]}
            onChange={(mode) => change({ mode: mode as Appearance["mode"] })}
          />
        </div>
        <div className="preference">
          <b>主题色</b>
          <span>{a.accent === "custom" ? a.custom : presets[a.accent][0]}</span>
        </div>
        <div className="swatches">
          {(Object.keys(presets) as (keyof typeof presets)[]).map((key) => (
            <button
              key={key}
              data-testid={"accent-" + key}
              title={presets[key][0]}
              aria-pressed={a.accent === key}
              style={
                {
                  "--light": presets[key][1],
                  "--dark": presets[key][2],
                } as React.CSSProperties
              }
              onClick={() => change({ accent: key })}
            >
              {a.accent === key && <Check />}
            </button>
          ))}
          <ColorPicker
            disabledAlpha
            value={a.custom}
            onChange={(c) =>
              change({ custom: c.toHexString(), accent: "custom" })
            }
          >
            <Button data-testid="custom-color">自定义</Button>
          </ColorPicker>
        </div>
        <div className="preference">
          <b>布局密度</b>
          <Segmented
            data-testid="density"
            value={a.density}
            options={[
              { label: "舒适", value: "default" },
              { label: "紧凑", value: "compact" },
            ]}
            onChange={(v) => change({ density: v as Appearance["density"] })}
          />
        </div>
        <div className="preference">
          <b>基础字号</b>
          <Segmented
            data-testid="font-size"
            value={a.font}
            options={[13, 14, 15, 16].map((value) => ({
              value,
              label: value + " px",
            }))}
            onChange={(font) => change({ font })}
          />
        </div>
        <div className="example">
          <small>实时预览</small>
          <div className="resource">
            <BookOpen />
            <span>
              <b>高等数学 · 课后练习</b>
              <small>
                <Clock3 size={14} /> 明天 23:59 截止
              </small>
            </span>
            <strong>待完成</strong>
          </div>
        </div>
      </div>
      <div className="sheet">
        <h2>账号与服务</h2>
        {actions.map(([label, desc, fn], i) => (
          <button
            key={label}
            className="resource"
            data-testid={
              "settings-" +
              [
                "canvas",
                "ai",
                "codex",
                "storage",
                "notifications",
                "skills",
                "privacy",
                "guide",
              ][i]
            }
            onClick={() => fn()}
          >
            <b>{label}</b>
            <small>{desc}</small>
            <ChevronRight />
          </button>
        ))}
        <div className="preference">
          知课 {data.version}
          <Button data-testid="update" onClick={() => checkRelease(true)}>
            检查更新
          </Button>
        </div>
        <div className="preference">
          每日首次启动时检查更新
          <Switch
            data-testid="auto-update"
            defaultChecked={localStorage.updates === "yes"}
            onChange={(v) => (localStorage.updates = v ? "yes" : "no")}
          />
        </div>
      </div>
    </div>
  );
}
