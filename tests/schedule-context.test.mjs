import { test } from "node:test";
import assert from "node:assert/strict";

import { resolveScheduleContext, scheduleContextChanged } from "../scripts/operator/schedule-context.js";

const metadataMap = new Map([
  ["e1::s1", { eventId: "e1", scheduleId: "s1", eventName: "説明会", label: "1日目", startAt: "2027-01-05T10:00", endAt: "2027-01-05T12:00" }]
]);

test("日程の文脈：確定した文脈と日程の情報から、名前と時刻を決める", () => {
  const next = resolveScheduleContext({
    context: { eventId: "e1", scheduleId: "s1", selectionConfirmed: true },
    activeEventId: "e1",
    metadataMap
  });
  assert.deepEqual(next, {
    eventId: "e1",
    scheduleId: "s1",
    scheduleKey: "e1::s1",
    eventName: "説明会",
    scheduleLabel: "1日目",
    startAt: "2027-01-05T10:00",
    endAt: "2027-01-05T12:00",
    selectionConfirmed: true,
    applySelection: true,
    assignmentDerivedSelection: false
  });
  assert.equal(scheduleContextChanged({ ...next }, next), false);
  assert.equal(scheduleContextChanged({ ...next, scheduleLabel: "2日目" }, next), true);
});

test("日程の文脈：文脈に何も無ければ、ディスプレイの割り当てから決める（確定はしない）", () => {
  const getAssignment = () => ({ eventId: "e1", scheduleId: "s1", scheduleLabel: "古い名前" });
  const next = resolveScheduleContext({ context: {}, activeEventId: "e1", getAssignment, metadataMap });
  assert.equal(next.scheduleKey, "e1::s1");
  assert.equal(next.scheduleLabel, "1日目");
  assert.equal(next.assignmentDerivedSelection, true);
  assert.equal(next.selectionConfirmed, false);
  // イベントを選んでいなければ、割り当ては見ない
  let asked = false;
  const none = resolveScheduleContext({ context: {}, activeEventId: "", getAssignment: () => ((asked = true), null) });
  assert.equal(asked, false);
  assert.equal(none.scheduleKey, "");
});

test("日程の文脈：確定していて currentSchedule があれば、それを日程にする", () => {
  const next = resolveScheduleContext({
    context: { selectionConfirmed: true },
    currentSchedule: "e1::s1",
    activeEventId: "e1",
    getAssignment: () => ({ eventId: "e2", scheduleId: "s9" }),
    metadataMap
  });
  assert.equal(next.eventId, "e1");
  assert.equal(next.scheduleId, "s1");
  // 割り当てを見る前に選択があったので、割り当てから決めたことにはしない
  assert.equal(next.assignmentDerivedSelection, false);
  assert.equal(next.selectionConfirmed, true);
});

test("日程の文脈：呼ぶ側が確定かを決められる", () => {
  const next = resolveScheduleContext({
    context: { eventId: "e1", scheduleId: "s1", selectionConfirmed: true },
    selectionConfirmedOption: false,
    activeEventId: "e1",
    metadataMap
  });
  assert.equal(next.selectionConfirmed, false);
  // 確定していない文脈の名前は使わない
  assert.equal(
    resolveScheduleContext({ context: { eventId: "e2", scheduleId: "s2", eventName: "x", selectionConfirmed: false } }).eventName,
    ""
  );
});
