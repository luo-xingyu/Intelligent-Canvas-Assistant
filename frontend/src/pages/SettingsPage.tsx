import LocalData from "../features/LocalData";
import { Runtime } from "../features/Runtime";
import { privacy, checkRelease } from "../features/workspace";
import { ServiceForm } from "../features/SettingsForms";
import { useSearchParams } from "react-router-dom";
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
export default function SettingsPage({ data }: { data?: Snapshot | null }) {
  const a = useThemeStore();
  const [params, setParams] = useSearchParams();
  const names: Record<string, string> = {
    appearance: "外观与主题",
    canvas: "Canvas 账号",
    ai: "AI 模型",
    codex: "外部工具接入（MCP）",
    storage: "存储与云盘同步",
    sync: "同步与提醒",
    local: "本机数据",
    about: "关于与更新",
  };
  const requested = params.get("section") ?? "appearance";
  const section = Object.hasOwn(names, requested) ? requested : "appearance";
  return (
    <div className="settingsGrid">
      <div className="sheet settingsNav">
        {Object.entries(names).map(([k, label]) => (
          <button
            key={k}
            aria-pressed={section === k}
            data-testid={"settings-" + k}
            onClick={() => setParams(k === "appearance" ? {} : { section: k })}
          >
            {label}
            <ChevronRight />
          </button>
        ))}
      </div>
      <div className="sheet">
        {section === "appearance" ? (
          <>
            <h2>外观与主题</h2>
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
            <div className="preference">
              <b>主题模式</b>
              <Segmented
                data-testid="theme-mode"
                value={a.mode}
                options={[
                  {
                    label: (
                      <span>
                        <i className="themeSample light" />
                        浅色
                      </span>
                    ),
                    value: "light",
                  },
                  {
                    label: (
                      <span>
                        <i className="themeSample dark" />
                        深色
                      </span>
                    ),
                    value: "dark",
                  },
                  {
                    label: (
                      <span>
                        <i className="themeSample auto" />
                        跟随系统
                      </span>
                    ),
                    value: "system",
                  },
                ]}
                onChange={(mode) =>
                  change({ mode: mode as Appearance["mode"] })
                }
              />
            </div>
            <div className="preference">
              <b>主题色</b>
              <span>
                {a.accent === "custom" ? a.custom : presets[a.accent][0]}
              </span>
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
                onChange={(v) =>
                  change({ density: v as Appearance["density"] })
                }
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
          </>
        ) : section === "local" ? (
          data ? (
            <LocalData data={data} />
          ) : (
            <p>正在读取账号信息…</p>
          )
        ) : section === "about" ? (
          <>
            <h2>关于与更新</h2>
            <div className="flow">
              <Button onClick={privacy}>数据与隐私</Button>
              <Button onClick={() => set({ welcome: true })}>
                重新运行配置向导
              </Button>
            </div>
            <div className="preference">
              知课 {data?.version}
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
            <Runtime />
          </>
        ) : (
          <>
            {section === "ai" && (
              <p>当前检索模式：{data?.rag ? "本地向量检索" : "基础检索"}</p>
            )}
            <ServiceForm key={section === "ai" ? "canvas" : section} section={section} />
          </>
        )}
      </div>
    </div>
  );
}
