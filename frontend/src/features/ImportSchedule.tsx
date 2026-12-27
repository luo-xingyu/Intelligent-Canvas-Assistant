import { Button, Modal, Upload, Alert } from "antd";
import { useState } from "react";
import { api, type ScheduleEntry } from "../api/endpoints";
import { read, study } from "./workspace";
export default function ImportSchedule() {
  const [open, show] = useState(false),
    [events, set] = useState<ScheduleEntry[]>([]),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load(file: File) {
    fail("");
    set([]);
    wait(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const rows = await api("timetable", body),
        key = (x: ScheduleEntry) => x.name + ":" + Date.parse(x.due),
        seen = new Set(read<ScheduleEntry[]>("events").map(key));
      const fresh = rows.filter((x) => !seen.has(key(x)) && seen.add(key(x)));
      if (!fresh.length) fail("没有可新增的日程，已跳过重复项");
      set(fresh);
    } catch (e) {
      fail(e instanceof Error ? e.message : "无法读取课表");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <Button
        type="text"
        onClick={() => {
          show(true);
          set([]);
          fail("");
        }}
      >
        导入课表
      </Button>
      <Modal
        open={open}
        title="导入本机日程"
        onCancel={() => show(false)}
        okText={"添加 " + events.length + " 项"}
        okButtonProps={{ disabled: !events.length || busy }}
        onOk={() => {
          const id = Date.now();
          study.calendar(events.map((x, i) => ({ ...x, local: id + i })));
          show(false);
        }}
      >
        <p>
          选择 ICS 日历，或按「课程名、开始时间、地点」排列的 XLSX /
          CSV。时间示例：2026-12-21 14:00。仅保存在本机。
        </p>
        <Upload
          accept=".csv,.xlsx,.ics"
          showUploadList={false}
          disabled={busy}
          beforeUpload={(file) => {
            load(file);
            return false;
          }}
        >
          <Button loading={busy}>选择课表文件</Button>
        </Upload>
        {error && <Alert type="warning" message={error} />}
        <div style={{ maxHeight: "40vh", overflow: "auto" }}>
          {events.map((x, i) => (
            <p key={i}>
              {new Date(x.due).toLocaleString()} · {x.name}
            </p>
          ))}
        </div>
      </Modal>
    </>
  );
}
