import { test } from "node:test";
import assert from "node:assert/strict";

import {
  formatScheduleDate,
  parseScheduleDateTime,
  formatScheduleText,
  splitSideTelopLines,
  resolveActiveRightPreset,
  resolveSideTelops,
  updateSideTelopFallback
} from "../scripts/display/side-telop.js";

test("formatScheduleText: 開始と終了が同じ日なら「日付 開始〜終了」", () => {
  assert.equal(
    formatScheduleText({ startAt: "2026-01-05T10:00", endAt: "2026-01-05T12:30", label: "1日目" }),
    "2026.1/5(月) 10:00〜12:30"
  );
});

test("formatScheduleText: 日をまたぐときは終わりにも日付を付ける", () => {
  assert.equal(
    formatScheduleText({ startAt: "2026-01-05T22:00", endAt: "2026-01-06T01:00" }),
    "2026.1/5(月) 22:00〜1/6(火)01:00"
  );
});

test("formatScheduleText: 時刻が無ければ日付、日付も無ければ表示名", () => {
  assert.equal(formatScheduleText({ date: "2026-01-05" }), "2026.1/5(月)");
  assert.equal(formatScheduleText({ startAt: "2026-01-05T10:00" }), "2026.1/5(月) 10:00");
  assert.equal(formatScheduleText({ label: " 1日目 " }), "1日目");
  assert.equal(formatScheduleText({}, "予備"), "予備");
});

test("formatScheduleDate・parseScheduleDateTime: 読めない値", () => {
  assert.equal(formatScheduleDate({ date: "未定" }), "未定");
  assert.equal(parseScheduleDateTime("2026/01/05 10:00"), null);
  assert.equal(parseScheduleDateTime(12345), null);
});

test("splitSideTelopLines: 1行目と、2行目以降を空白でつないだもの", () => {
  assert.deepEqual(splitSideTelopLines("イベント\n 2026.1/5 \n\n会場"), { primary: "イベント", secondary: "2026.1/5 会場" });
  assert.deepEqual(splitSideTelopLines(""), { primary: "", secondary: "" });
});

test("resolveActiveRightPreset: 選択位置を範囲に収め、無ければ既定の文字", () => {
  assert.equal(resolveActiveRightPreset({ right: { items: ["a", "b"], activeIndex: 5 } }, "既定"), "b");
  assert.equal(resolveActiveRightPreset({ right: { items: ["a", "b"], activeIndex: -1 } }, "既定"), "a");
  assert.equal(resolveActiveRightPreset({ right: { items: [" "] } }, "既定"), "既定");
  assert.equal(resolveActiveRightPreset(null, "既定"), "既定");
});

test("resolveSideTelops: 値が空・未指定なら既定の文字。古いキーも読む", () => {
  const fallback = { left: "左", right: "右" };
  assert.deepEqual(resolveSideTelops({}, fallback), fallback);
  assert.deepEqual(resolveSideTelops({ sideTelopLeft: " L ", sideRight: "R" }, fallback), { left: "L", right: "R" });
  assert.deepEqual(resolveSideTelops({ sideTelopLeft: "", sideTelopRight: undefined }, fallback), fallback);
});

test("updateSideTelopFallback: 既定の文字を表示している側だけ切り替える", () => {
  const state = { fallback: { left: "左", right: "右" }, active: { left: "左", right: "手動" } };
  assert.deepEqual(updateSideTelopFallback(state, { left: "新しい左", right: "新しい右" }), {
    fallback: { left: "新しい左", right: "新しい右" },
    payload: { sideTelopLeft: "新しい左" }
  });
  assert.deepEqual(updateSideTelopFallback(state, { left: "" }).fallback, { left: "左", right: "右" });
});
