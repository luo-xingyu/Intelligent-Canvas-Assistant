import { connectionsQuery } from "../../api/queries";
import { Select } from "antd";
import { useEffect, useState } from "react";
import { api } from "../../api/endpoints";
import { setModel, tell } from "../../features/workspace";
import { useChatStore } from "../../stores/useChatStore";

type Profile = { id: string; name: string; MODEL: string; AI_PROVIDER: string };
const providers: Record<string, string> = {
  api: "API",
  ollama: "Ollama",
  codex: "Codex CLI",
};

export default function ModelPicker({ busy = false }: { busy?: boolean }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [active, setActive] = useState("");
  const [loading, setLoading] = useState(true);
  const switching = useChatStore((s) => s.modelSwitching);
  const chatBusy = useChatStore((s) => s.busy);

  useEffect(() => {
    const controller = new AbortController();
    let request = 0;
    function refresh() {
      const current = ++request;
      connectionsQuery
        .read()
        .then((result) => {
          if (controller.signal.aborted || request !== current) return;
          setProfiles((result.modelProfiles || []) as Profile[]);
          setActive((result.activeModelProfile || "") as string);
        })
        .catch((error) => {
          if (!controller.signal.aborted && request === current)
            tell(error.message);
        })
        .finally(() => {
          if (!controller.signal.aborted && request === current)
            setLoading(false);
        });
    }
    refresh();
    window.addEventListener("model-profiles-changed", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("model-profiles-changed", refresh);
    };
  }, []);

  async function switchModel(id: string) {
    if (useChatStore.getState().modelSwitching) return;
    useChatStore.setState({ modelSwitching: true });
    try {
      const result = await api("connections", {
        section: "ai",
        op: id ? "switch" : "local",
        id,
      });
      setActive(id);
      if (typeof result.model === "string") setModel(result.model);
      window.dispatchEvent(new Event("model-profiles-changed"));
    } catch (error) {
      tell((error as Error).message);
    } finally {
      useChatStore.setState({ modelSwitching: false });
    }
  }

  return (
    <Select
      className="modelPicker"
      aria-label="当前AI模型"
      data-testid="active-model-picker"
      style={{ minWidth: 160, maxWidth: "100%" }}
      value={active}
      disabled={loading || busy || chatBusy || switching}
      loading={loading || switching}
      onChange={switchModel}
      options={[
        { value: "", label: "本地规则" },
        ...profiles.map((p) => ({
          value: p.id,
          label: `${p.name} · ${providers[p.AI_PROVIDER] || p.AI_PROVIDER}`,
        })),
      ]}
    />
  );
}
