import { test } from "node:test";
import assert from "node:assert/strict";

import { resolveScheduleFormValues } from "../src/lib/schedule-form.js";

test("resolveScheduleFormValues は、入力を保存する値にする", () => {
  assert.deepEqual(
    resolveScheduleFormValues({ label: " 1日目 ", location: " 会場 ", date: "2026-12-19", start: "10:00", end: "12:00" }),
    {
      label: "1日目",
      location: "会場",
      date: "2026-12-19",
      startValue: "2026-12-19T10:00",
      endValue: "2026-12-19T12:00",
      recruitGl: true
    }
  );
});

test("resolveScheduleFormValues は、終わりが始まりより前なら翌日の時刻にする", () => {
  const values = resolveScheduleFormValues({ label: "夜", date: "2026-12-19", start: "22:00", end: "01:00", recruitGl: false });
  assert.equal(values.endValue, "2026-12-20T01:00");
  assert.equal(values.recruitGl, false);
});

test("resolveScheduleFormValues は、足りない入力を画面に出す文で知らせる", () => {
  assert.throws(() => resolveScheduleFormValues({ label: " ", date: "2026-12-19", start: "10:00", end: "12:00" }), /表示名/);
  assert.throws(() => resolveScheduleFormValues({ label: "a", date: "", start: "10:00", end: "12:00" }), /日付/);
  assert.throws(() => resolveScheduleFormValues({ label: "a", date: "2026-12-19", start: "", end: "12:00" }), /時刻/);
});
