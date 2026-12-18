import { test } from "node:test";
import assert from "node:assert/strict";

import { computeEventsPanel } from "../src/events/events-panel-state.js";

const events = [
  { id: "a", name: "春のイベント", scheduleCount: 2 },
  { id: "b", name: "", scheduleCount: 0 }
];

test("イベントの一覧：名前がなければ id を出し、日程の数を添える", () => {
  const state = computeEventsPanel({ events, selectedEventId: "", batchIds: [], signedIn: true });
  assert.deepEqual(state.items, [
    { id: "a", name: "春のイベント", meta: "日程 2 件" },
    { id: "b", name: "b", meta: "日程 0 件" }
  ]);
  assert.equal(state.selectionNoteVisible, true, "選んでいなければ案内を出す");
  assert.equal(state.selectedLabel, "");
});

test("選んだイベントの名前を出し、選ばれているもの（選択中が先頭）から無くなったイベントを外す", () => {
  const state = computeEventsPanel({ events, selectedEventId: "a", batchIds: new Set(["b", "gone"]), signedIn: true });
  assert.equal(state.selectedId, "a");
  assert.equal(state.selectedLabel, "春のイベント");
  assert.deepEqual(state.selectedIds, ["a", "b"]);
  assert.equal(state.selectionNoteVisible, false);
  const missing = computeEventsPanel({ events, selectedEventId: "gone", batchIds: [], signedIn: true });
  assert.equal(missing.selectedId, "");
});

test("ボタン：ログインしていなければ押せない。印刷はイベントがあるときだけ", () => {
  const signedOut = computeEventsPanel({ events, selectedEventId: "", batchIds: [], signedIn: false });
  assert.deepEqual([signedOut.canAdd, signedOut.canPrint, signedOut.canRefresh], [false, false, false]);
  const empty = computeEventsPanel({ events: [], selectedEventId: "", batchIds: [], signedIn: true });
  assert.deepEqual([empty.canAdd, empty.canPrint, empty.canRefresh], [true, false, true]);
  assert.equal(empty.selectionNoteVisible, false, "イベントがなければ案内は出さない");
});
