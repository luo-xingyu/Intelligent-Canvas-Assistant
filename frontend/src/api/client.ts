export async function request(
  action: string,
  payload: object = {},
  signal?: AbortSignal,
  streamTask?: string,
) {
  const form = payload instanceof FormData;
  const task =
    signal && ["rank", "chat", "tutor", "check", "analyze"].includes(action)
      ? crypto.randomUUID()
      : "";
  const stop = () => {
    void request("codex", { op: "cancel", key: task }).catch(() => {});
  };
  if (task) signal?.addEventListener("abort", stop, { once: true });
  const res = await fetch("/api/" + action, {
    method: "POST",
    headers: {
      "X-Canvas": "local",
      ...((streamTask || task) && { "X-Zhike-Task": streamTask || task }),
      ...(!form && { "Content-Type": "application/json" }),
    },
    body: form ? payload : JSON.stringify(payload),
    signal,
  }).finally(() => {
    signal?.removeEventListener("abort", stop);
  });
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.error || "请求失败：" + res.status,
    );
  return res;
}
