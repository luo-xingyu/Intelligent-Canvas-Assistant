export async function request(
  action: string,
  payload: object = {},
  signal?: AbortSignal,
) {
  const form = payload instanceof FormData;
  const res = await fetch("/api/" + action, {
    method: "POST",
    headers: {
      "X-Canvas": "local",
      ...(!form && { "Content-Type": "application/json" }),
    },
    body: form ? payload : JSON.stringify(payload),
    signal,
  });
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.error || "请求失败：" + res.status,
    );
  return res;
}
