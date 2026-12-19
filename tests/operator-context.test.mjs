import { test } from "node:test";
import assert from "node:assert/strict";

import { buildOperatorContext, operatorContextSignature } from "../src/lib/operator-context.js";

const SCHEDULES = [
  { id: "s1", label: "1日目", location: "会場A", startAt: "2026-12-19T10:00", endAt: "2026-12-19T12:00" },
  { id: "s2", label: "2日目", location: "会場B" }
];
const base = {
  event: { id: "e1", name: "春" },
  schedules: SCHEDULES,
  selectedScheduleId: "",
  committedScheduleId: "",
  committedScheduleLabel: "",
  scheduleCommitted: false,
  sessionId: "sess",
  ownerUid: "u1"
};

test("buildOperatorContext は、選んでいる日程（無ければ確定した日程）で文脈を作る", () => {
  const selected = buildOperatorContext({ ...base, selectedScheduleId: "s2" });
  assert.equal(selected.scheduleId, "s2");
  assert.equal(selected.location, "会場B");
  assert.equal(selected.selectionConfirmed, false);
  assert.equal(selected.ownerUid, "u1");

  const committed = buildOperatorContext({ ...base, committedScheduleId: "s1", committedScheduleLabel: "1日目" });
  assert.equal(committed.scheduleId, "s1");
  assert.equal(committed.startAt, "2026-12-19T10:00");
  assert.equal(committed.committedScheduleKey, "e1::s1");
  assert.equal(committed.scheduleKey, "e1::s1");
  assert.equal(committed.selectionConfirmed, true);
});

test("buildOperatorContext は、イベントを選んでいなければ空の文脈にする", () => {
  const empty = buildOperatorContext({ ...base, event: null, schedules: [], ownerUid: "" });
  assert.equal(empty.eventId, "");
  assert.equal(empty.scheduleKey, "");
  assert.equal(empty.selectionConfirmed, false);
  assert.equal("ownerUid" in empty, false);
});

test("operatorContextSignature は、文脈の中身が同じなら同じになる", () => {
  const a = buildOperatorContext({ ...base, selectedScheduleId: "s1" });
  const b = buildOperatorContext({ ...base, selectedScheduleId: "s1" });
  assert.equal(operatorContextSignature(a), operatorContextSignature(b));
  assert.notEqual(operatorContextSignature(a), operatorContextSignature(buildOperatorContext({ ...base, selectedScheduleId: "s2" })));
});
