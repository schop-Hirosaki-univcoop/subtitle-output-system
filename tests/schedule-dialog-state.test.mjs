import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizeDateInputValue,
  monthOf,
  shiftMonth,
  monthTitle,
  buildCalendarCells,
  collectLocationOptions,
  prepareScheduleDialog,
  pickScheduleDate,
  scheduleDialogState
} from "../src/events/schedule-dialog-state.js";

test("日程のダイアログ：日付を YYYY-MM-DD にそろえる。読めなければ空", () => {
  assert.equal(normalizeDateInputValue("2026-12-19"), "2026-12-19");
  assert.equal(normalizeDateInputValue("2026-12-19T10:00"), "2026-12-19");
  assert.equal(normalizeDateInputValue(""), "");
  assert.equal(normalizeDateInputValue("あした"), "");
  assert.equal(monthOf("2026-12-19"), "2026-12");
  assert.equal(monthOf(""), "");
});

test("日程のダイアログ：月をずらす（年をまたぐ）。見出しは「2026年12月」", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(monthTitle("2026-12"), "2026年12月");
});

test("日程のダイアログ：カレンダーは月の初めの週の日曜日から42日", () => {
  const cells = buildCalendarCells("2026-12", "2026-12-19", "2026-12-01");
  assert.equal(cells.length, 42);
  // 2026年12月1日は火曜日なので、11月29日（日）から始まる
  assert.deepEqual(cells[0], { key: "2026-11-29", day: 29, outside: true, today: false, selected: false });
  assert.deepEqual(cells[2], { key: "2026-12-01", day: 1, outside: false, today: true, selected: false });
  assert.deepEqual(cells.filter((cell) => cell.selected).map((cell) => cell.key), ["2026-12-19"]);
  assert.equal(cells[41].key, "2027-01-09");
});

test("日程のダイアログ：場所の候補は重ねずに並べ、入れておく場所も含める", () => {
  assert.deepEqual(
    collectLocationOptions(new Set(["講堂", " 第2会議室 "]), [{ location: "講堂" }, { location: "第10会議室" }, {}], "体育館"),
    ["講堂", "体育館", "第2会議室", "第10会議室"]
  );
});

test("日程のダイアログ：開くと中身を入れ直し、カレンダーを日付の月にする。日付を選ぶと覚えておく", () => {
  scheduleDialogState.error = "前のエラー";
  prepareScheduleDialog({ mode: "edit", scheduleId: "s1", form: { label: "1日目", date: "2026-12-19" }, locations: ["講堂"] });
  assert.equal(scheduleDialogState.mode, "edit");
  assert.equal(scheduleDialogState.error, "");
  assert.equal(scheduleDialogState.month, "2026-12");
  assert.equal(scheduleDialogState.form.recruitGl, true);
  pickScheduleDate("2027-02-03");
  assert.equal(scheduleDialogState.form.date, "2027-02-03");
  assert.equal(scheduleDialogState.month, "2027-02");
  assert.equal(scheduleDialogState.lastPickedDate, "2027-02-03");
});
