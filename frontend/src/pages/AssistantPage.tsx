import {
  useMessages,
  newSession,
  renameSession,
  removeSession,
  sessions,
  study,
  clearConversation,
  connections,
} from "../features/workspace";
import { Chat } from "../features/Chat";
import { Skills } from "../features/Skills";
import { Button, Segmented, Switch } from "antd";
import { useEffect, useState } from "react";
import { PanelLeft, Pencil, Trash2 } from "lucide-react";
import { useChatStore } from "../stores/useChatStore";
import { useData } from "./shared";
export default function AssistantPage() {
  useEffect(
    () => () => {
      useMessages.setState({ allowCourses: false });
    },
    [],
  );
  const { engine, sessions: history, busy, count } = useChatStore(),
    data = useData();
  const [section, open] = useState("对话助手"),
    [collapsed, collapse] = useState(false);
  return (
    <div
      className={
        "assistant " +
        (section === "对话助手" ? "talking" : "automating") +
        (collapsed ? " collapsed" : "")
      }
    >
      <Segmented
        data-testid="assistant-tabs"
        options={["对话助手", "技能与自动化"]}
        value={section}
        onChange={open}
      />
      {section === "对话助手" ? (
        <>
          <div className="sessionBar sheet">
            <Button
              block
              disabled={busy}
              onClick={() => newSession()}
              data-testid="new-session"
            >
              ＋ 新建对话
            </Button>
            <small>历史会话</small>
            {history.map((s, i) => (
              <div className="sessionRow" key={i}>
                <button
                  disabled={busy}
                  title={s.title}
                  onClick={() => newSession(i)}
                >
                  {s.title}
                </button>
                <button title="重命名" onClick={() => renameSession(i)}>
                  <Pencil />
                </button>
                <button title="删除" onClick={() => removeSession(i)}>
                  <Trash2 />
                </button>
              </div>
            ))}
            <Button type="link" onClick={sessions}>
              问答记录
            </Button>
          </div>
          <div className="engine flow">
            <Button
              title="会话列表"
              icon={<PanelLeft />}
              onClick={() => collapse(!collapsed)}
            />
            <Segmented
              data-testid="chat-engine"
              disabled={busy}
              value={engine}
              options={[
                { label: "校内模型 · " + data.model, value: "default" },
                { label: "Codex CLI", value: "codex" },
              ]}
              onChange={(v) => {
                useMessages.setState({ allowCourses: false });
                study.session(v);
              }}
            />
            {engine === "codex" && (
              <label>
                <Switch
                  disabled={busy}
                  id="courseAccess"
                  onChange={(allowCourses) =>
                    useMessages.setState({ allowCourses })
                  }
                  data-testid="course-access"
                />{" "}
                允许只读查课
              </label>
            )}
            <small>引用 {count} 份</small>
            <Button onClick={clearConversation} disabled={busy}>
              清空对话
            </Button>
            <Button type="link" onClick={() => connections("ai")}>
              模型设置
            </Button>
          </div>
          <Chat />
        </>
      ) : (
        <div className="sheet">
          <div id="assistant-skills">
            <Skills />
          </div>
        </div>
      )}
    </div>
  );
}
