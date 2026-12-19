export function groupScore(grades, rules = {}) {
  const keep = grades.filter(
    (g) => Number.isFinite(g.score) && g.possible > 0 && !g.excused && !g.omit,
  );
  const sum = (field) => keep.reduce((n, x) => n + x[field], 0);
  const excluded = [];
  for (const kind of ["drop_lowest", "drop_highest"]) {
    for (let i = 0; i < (rules[kind] || 0) && keep.length > 1; i++) {
      const total = sum("score"),
        max = sum("possible");
      const candidates = keep.filter(
        (x) => !(rules.never_drop || []).map(String).includes(String(x.remote)),
      );
      const remaining = (g) => (total - g.score) / (max - g.possible);
      const remove = candidates.sort(
        (a, b) =>
          (remaining(a) - remaining(b)) * (kind === "drop_lowest" ? -1 : 1),
      )[0];
      if (!remove) break;
      excluded.push(remove.name);
      keep.splice(keep.indexOf(remove), 1);
    }
  }
  const possible = sum("possible"),
    score = sum("score");
  return {
    excluded,
    possible,
    score,
    percent: possible ? (100 * score) / possible : null,
  };
}
export function forecast(rows) {
  const active = rows.filter((r) => r.credit > 0 && Number.isFinite(r.gpa));
  const credits = active.reduce((s, r) => s + r.credit, 0);
  const points = active.reduce((s, r) => s + r.credit * r.gpa, 0);
  return { credits, points, average: credits ? points / credits : null };
}
