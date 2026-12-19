import {
  useMessages,
  newSession,
  sessions,
  study,
  clearConversation,
  connections,
} from "../features/workspace";
import { Chat } from "../features/Chat";
import { Skills } from "../features/Skills";
import { Button, Segmented, Switch } from "antd";
import { useEffect, useState } from "react";
import { History, Plus, Settings2 } from "lucide-react";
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
  const revision = useMessages((s) => s.revision);
  const [section, open] = useState("对话助手");
  return (
    <div
      className={
        "assistant " + (section === "对话助手" ? "talking" : "automating")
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
          <div className="chatActions flow">
            <Button
              icon={<History size={16} />}
              disabled={busy}
              onClick={sessions}
            >
              问答记录{history.length ? " · " + history.length : ""}
            </Button>
            <Button
              type="primary"
              icon={<Plus size={16} />}
              disabled={busy}
              onClick={() => newSession()}
              data-testid="new-session"
            >
              新建对话
            </Button>
          </div>
          <div className="engine flow">
            <Segmented
              data-testid="chat-engine"
              disabled={busy}
              value={engine}
              options={[
                {
                  label:
                    data.model === "本地规则"
                      ? data.model
                      : "校内模型 · " + data.model,
                  value: "default",
                },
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
            <Button type="text" onClick={clearConversation} disabled={busy}>
              清空对话
            </Button>
            <Button
              type="text"
              icon={<Settings2 size={16} />}
              onClick={() => connections("ai")}
            >
              模型设置
            </Button>
          </div>
          <Chat key={revision} />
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
