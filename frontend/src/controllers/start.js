tab = workspace.initial;
window.study = {
  select(id) {
    selected = id;
  },
  choose(ids) {
    chosen = ids;
  },
  label(ids) {
    chosen = ids;
    editLabels();
  },
  day(date, c) {
    dateFocus = new Date(date + "T12:00");
    calCourse = c;
  },
  lessons(rows) {
    events = rows;
  },
  video(name) {
    videoCourse = name;
    show(4);
  },
  session(engine) {
    write("engine", engine);
    redrawChat();
  },
  form(target, key) {
    const sections = {
      canvas: () => connections("canvas", target),
      ai: () => connections("ai", target),
      codex: () => agentSetup(target),
      sync: () => syncSettings(target),
      storage: () => storagePanel(target),
      skills: () => taskCenter(false, target),
    };
    return sections[key]?.();
  },
  route(i, name = "") {
    if (i === 7 && course !== name) {
      course = name;
      courseTab = "a";
    }
    show(i);
  },
  async review(token) {
    pending = await api("preview", { token });
    displayPreview();
  },
  calendar(rows) {
    write("events", read("events").concat(rows));
    dateFocus = new Date(rows[0].due);
    workspace.date(day(dateFocus));
    calCourse = "";
    show(8);
  },
  history(row) {
    write("answers", [row, ...read("answers")].slice(0, 30));
  },
};
sync(false, true)
  .then(() => workspace.ready(data))
  .catch((e) => {
    workspace.failed();
    $("view").innerHTML =
      `<div class="panel"><h2>无法读取课程</h2><p>${esc(e.message)}</p><button class="primary" onclick="connections()">检查 Canvas 设置</button> <button onclick="location.reload()">重试</button></div>`;
  });
