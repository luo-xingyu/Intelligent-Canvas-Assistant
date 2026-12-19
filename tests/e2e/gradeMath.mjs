import assert from "node:assert/strict";
import {
  groupScore,
  forecast,
} from "../../frontend/src/features/gradeMath.mjs";
const rows = [
  { remote: 1, name: "小测", possible: 5, score: 1 },
  { remote: 2, name: "期末", possible: 100, score: 55 },
  { remote: 3, name: "实验", possible: 100, score: 96 },
];
assert.deepEqual(groupScore(rows, { drop_lowest: 1 }).excluded, ["期末"]);
assert.deepEqual(
  groupScore(rows, { drop_lowest: 1, never_drop: ["2"] }).excluded,
  ["小测"],
);
assert.deepEqual(groupScore(rows, { drop_highest: 1 }).excluded, ["实验"]);
assert.equal(groupScore([{ possible: 10, score: null }]).percent, null);
assert.equal(
  forecast([
    { credit: 3, gpa: 4 },
    { credit: 1, gpa: 3 },
    { credit: 4, gpa: null },
  ]).average,
  3.75,
);
import { gradeCard, anki } from "../../frontend/src/features/repetition.mjs";
const first = gradeCard({ q: "1<2", a: "yes\ncorrect" }, false, 0);
assert.equal(first.due, 86400000);
assert.equal(gradeCard(first, true, 0).due, 600000);
assert.equal(gradeCard(first, false, 0).days, 2);
assert.ok(anki([first]).includes("1&lt;2\tyes<br>correct\tzhike"));
