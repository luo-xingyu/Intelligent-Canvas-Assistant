import { create } from "zustand";
type Prompt = { text: string; finish: (ok: boolean) => void };
export const usePrompt = create<{ current?: Prompt }>(() => ({}));
export function confirmAction(text: string) {
  if (usePrompt.getState().current) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    usePrompt.setState({
      current: {
        text,
        finish(ok) {
          usePrompt.setState({ current: undefined });
          resolve(ok);
        },
      },
    });
  });
}
