// Transitional entry points for the existing imperative readers and chat renderer.
import { createRoot, type Root } from "react-dom/client";
import { lazy, Suspense } from "react";
const RichContent = lazy(() => import("./RichContent"));
const roots = new WeakMap<HTMLElement, Root>();
export function markdown(el: HTMLElement, text: string) {
  let root = roots.get(el);
  if (!root) {
    root = createRoot(el);
    roots.set(el, root);
  }
  root.render(
    <Suspense fallback={text}>
      <RichContent text={text} />
    </Suspense>,
  );
}
export function controls(container: HTMLElement) {
  const counts = new Map<string, number>();
  for (const node of container.querySelectorAll<HTMLElement>(
    "button,input,select,textarea",
  )) {
    if (node.dataset.testid) continue;
    const action = node.getAttribute("onclick")?.match(/^([A-Za-z]+)\(/)?.[1];
    const key =
      node.id ||
      node.getAttribute("name") ||
      action ||
      node.getAttribute("aria-label") ||
      node.title ||
      node.getAttribute("placeholder") ||
      node.textContent?.trim().slice(0, 24) ||
      node.tagName.toLowerCase();
    const n = counts.get(key) || 0;
    counts.set(key, n + 1);
    node.dataset.testid = container.id + "-" + key + (n ? "-" + n : "");
  }
}
