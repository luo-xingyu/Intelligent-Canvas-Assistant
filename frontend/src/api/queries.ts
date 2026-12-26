import { api } from "./endpoints";

// Only share simultaneous reads. Never cache a response across profile changes.
function shared<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return {
    read() {
      if (!pending) {
        const task = load().finally(() => {
          if (pending === task) pending = undefined;
        });
        pending = task;
      }
      return pending;
    },
    invalidate() {
      pending = undefined;
    },
  };
}
export const connectionsQuery = shared(() => api("connections", {}));
window.addEventListener("model-profiles-changed", connectionsQuery.invalidate);
