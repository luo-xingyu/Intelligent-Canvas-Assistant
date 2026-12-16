import { Button } from "antd";
import { useState } from "react";
export function SaveButton({
  label,
  save,
}: {
  label: string;
  save: (report: (text: string) => void) => Promise<void>;
}) {
  const [busy, wait] = useState(false),
    [text, report] = useState(label);
  return (
    <Button
      loading={busy}
      onClick={async () => {
        wait(true);
        try {
          await save(report);
        } finally {
          wait(false);
        }
      }}
    >
      {text}
    </Button>
  );
}
