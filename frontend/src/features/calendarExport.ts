export function day(d: Date) {
  let x = new Date(d);
  return [
    x.getFullYear(),
    String(x.getMonth() + 1).padStart(2, "0"),
    String(x.getDate()).padStart(2, "0"),
  ].join("-");
}

export function downloadCalendar(entries: { due: string; name: string }[]) {
  const stamp = (t: string | number) =>
    new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  let text = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ZhiKe//Student//ZH",
    ...entries.flatMap((x, i) => [
      "BEGIN:VEVENT",
      "UID:" + stamp(x.due) + "-" + i + "@zhike",
      "DTSTAMP:" + stamp(Date.now()),
      "DTSTART:" + stamp(x.due),
      "SUMMARY:" +
        String(x.name)
          .replace(/[\\;,]/g, "\\$&")
          .replace(/[\r\n]+/g, "\\n"),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
  a.download = "知课.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
