import { test } from "node:test";
import assert from "node:assert/strict";

import { chooseQuestionFit, QUESTION_FIT_RULES, chooseLargeQuestionSize, LARGE_QUESTION_RULES } from "../scripts/display/question-fit.js";

// 試しの組み方：幅 available / scale で組むと、行数は「1行の幅 × scale ÷ 使える幅」の切り上げ
const AVAILABLE = 1000;
const fit = (naturalWidth) =>
  chooseQuestionFit({
    naturalWidth,
    availableWidth: AVAILABLE,
    linesAt: (scale) => Math.ceil((naturalWidth * scale) / AVAILABLE - 1e-9)
  });

test("縮めずに1行に収まれば、そのまま1行", () => {
  assert.deepEqual(fit(900), { scale: 1, lines: 1 });
  assert.deepEqual(fit(1000), { scale: 1, lines: 1 });
});

test("90% 以上に縮めれば1行に収まるなら、1行で縮める", () => {
  const result = fit(1050);
  assert.equal(result.lines, 1);
  assert.ok(result.scale >= QUESTION_FIT_RULES.singleLineMinScale && result.scale < 1);
  assert.ok(1050 * result.scale <= AVAILABLE);
});

test("90% でも1行に収まらなければ、縮めずに2行", () => {
  assert.deepEqual(fit(1200), { scale: 1, lines: 2 });
});

test("縮めずに2行に収まらなければ、2行に収まるいちばん縮めない割合（75% まで）", () => {
  const result = fit(2300);
  assert.equal(result.lines, 2);
  assert.ok(result.scale >= QUESTION_FIT_RULES.minScale && result.scale < 1);
  // 2行に収まる上限（2 / 2.3 ≒ 0.869）に近いこと
  assert.ok(result.scale > 0.86 && result.scale <= 2 / 2.3);
});

test("75% でも2行に収まらなければ、3行（縮めずに収まればそのまま）", () => {
  assert.deepEqual(fit(2900), { scale: 1, lines: 3 });
});

test("縮めずに3行に収まらなければ、3行に収まるいちばん縮めない割合", () => {
  const result = fit(3500);
  assert.equal(result.lines, 3);
  assert.ok(result.scale > 0.85 && result.scale <= 3 / 3.5);
});

test("75% で3行にも収まらなければ、75% のまま行を増やす", () => {
  assert.deepEqual(fit(5000), { scale: 0.75, lines: 4 });
});

test("幅が測れないときは、縮めない", () => {
  assert.deepEqual(chooseQuestionFit({ naturalWidth: 0, availableWidth: 1000, linesAt: () => 1 }), { scale: 1, lines: 1 });
  assert.deepEqual(chooseQuestionFit({ naturalWidth: 500, availableWidth: 0, linesAt: () => 1 }), { scale: 1, lines: 1 });
});

// display2.html：箱に収まる、いちばん大きな字
test("display2：短い質問は、いちばん大きな字のまま", () => {
  assert.equal(chooseLargeQuestionSize({ fitsAt: () => true }), LARGE_QUESTION_RULES.maxSize);
});

test("display2：長い質問は、収まるいちばん大きな字に小さくする（今の display.html の大きさより小さくはしない）", () => {
  const limit = 4.4; // この大きさ（vw）までなら収まる
  const size = chooseLargeQuestionSize({ fitsAt: (s) => s <= limit });
  assert.ok(size <= limit && limit - size < 0.03, String(size));
  assert.ok(size >= LARGE_QUESTION_RULES.minSize);
  assert.equal(chooseLargeQuestionSize({ fitsAt: () => false }), LARGE_QUESTION_RULES.minSize);
});

test("display2：いちばん大きい字は今の 1.35 倍ほど、いちばん小さい字は今と同じ", () => {
  assert.equal(LARGE_QUESTION_RULES.minSize, 90 / 23.7);
  assert.ok(Math.abs(LARGE_QUESTION_RULES.maxSize / LARGE_QUESTION_RULES.minSize - 1.354) < 0.01);
});
