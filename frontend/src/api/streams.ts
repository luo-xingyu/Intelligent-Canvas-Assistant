import { request } from "./client";
import { api } from "./endpoints";
type Frame = {
  delta?: string;
  text?: string;
  phase?: string;
  done?: boolean;
  error?: string;
  refs?: unknown[];
};
export async function stream(
  action: "answer" | "codexChat",
  body: Record<string, unknown>,
  signal: AbortSignal,
  emit: (event: Frame) => void,
) {
  const cancel = () => {
    if (action === "codexChat")
      void api("codex", { op: "cancel", key: body.key }).catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const res = await request(action, body, signal);
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "",
      done = false;
    for (;;) {
      const chunk = await reader.read();
      const lines = (rest + (chunk.value || "")).split("\n");
      rest = chunk.done ? "" : lines.pop()!;
      for (const line of lines.filter(Boolean)) {
        const frame: Frame = JSON.parse(line);
        if (frame.error) throw Error(frame.error);
        emit(frame);
        done ||= !!frame.done;
      }
      if (chunk.done) break;
    }
    if (!done) throw Error("回答中断，请重试");
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
