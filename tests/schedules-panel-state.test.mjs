import { test } from "node:test";
import assert from "node:assert/strict";

import { computeSchedulesPanel } from "../src/events/schedules-panel-state.js";

const schedules = [
  { id: "s2", label: "2日目", startAt: "2026-12-19T10:00:00+09:00", endAt: "2026-12-19T12:00:00+09:00", location: "" },
  { id: "s1", label: "1日目", startAt: "2026-12-18T10:00:00+09:00", endAt: "2026-12-18T12:00:00+09:00", location: " 会場A " },
  { id: "s3", label: "", date: "", location: "" }
];
const base = { schedules, selectedScheduleId: "", batchIds: [], signedIn: true, hasEvent: true };

test("日程の一覧：日時の順に並べ、時間と会場を添え、テロップ操作中の日程に印を付ける", () => {
  const state = computeSchedulesPanel({ ...base, committedId: "s2" });
  assert.deepEqual(state.items.map((item) => item.id), ["s3", "s1", "s2"]);
  const byId = Object.fromEntries(state.items.map((item) => [item.id, item]));
  assert.match(byId.s1.meta, /会場 会場A$/);
  assert.equal(byId.s3.name, "s3", "名前がなければ id を出す");
  assert.equal(byId.s2.badge, "テロップ操作中");
  assert.equal(byId.s1.badge, "");
  assert.equal(state.committedLabel, "2日目");
});

test("テロップ操作中の名前は、渡された名前を優先し、なければ日程の名前、それもなければ id", () => {
  assert.equal(computeSchedulesPanel({ ...base, committedId: "s1", committedLabel: "初日" }).committedLabel, "初日");
  assert.equal(computeSchedulesPanel({ ...base, committedId: "gone" }).committedLabel, "gone");
  assert.equal(computeSchedulesPanel(base).committedLabel, "");
});

test("選択と案内：選べば名前を出し、選ばれているもの（選択中が先頭）から無くなった日程を外す", () => {
  const none = computeSchedulesPanel(base);
  assert.equal(none.selectionNoteVisible, true);
  const selected = computeSchedulesPanel({ ...base, selectedScheduleId: "s1", batchIds: new Set(["s2", "gone"]) });
  assert.equal(selected.selectedLabel, "1日目");
  assert.deepEqual(selected.selectedIds, ["s1", "s2"]);
  assert.equal(selected.selectionNoteVisible, false);
});

test("ボタン：ログインしてイベントを選んでいるときだけ、追加と再読み込みが押せる", () => {
  const noEvent = computeSchedulesPanel({ ...base, schedules: [], hasEvent: false });
  assert.deepEqual([noEvent.canAdd, noEvent.canRefresh, noEvent.selectionNoteVisible], [false, false, false]);
  const signedOut = computeSchedulesPanel({ ...base, signedIn: false });
  assert.deepEqual([signedOut.canAdd, signedOut.canRefresh], [false, false]);
});
