import { test } from "node:test";
import assert from "node:assert/strict";
import { buildScheduleKey } from "../scripts/shared/channel-paths.js";
import {
  parseActiveSchedule,
  evaluateScheduleConflict,
  parseLockResponse,
  isLegacyLockedByOtherError,
  isDisplayUnavailableError
} from "../scripts/shared/schedule-conflict.js";

const assignmentA = parseActiveSchedule({
  eventId: "ev1",
  scheduleId: "day1",
  lockedByUid: "u1",
  lockedByName: "Aさん",
  lockedAt: 100
});

test("buildScheduleKey は GAS と同じ規則でキーを作る", () => {
  assert.equal(buildScheduleKey("ev1", "day1"), "ev1::day1");
  assert.equal(buildScheduleKey(" ev1 ", " day1 "), "ev1::day1");
  assert.equal(buildScheduleKey("ev1", ""), "ev1::__default_schedule__");
  assert.equal(buildScheduleKey("", "day1"), "");
});

test("parseActiveSchedule は不正なデータを null にする", () => {
  assert.equal(parseActiveSchedule(null), null);
  assert.equal(parseActiveSchedule("x"), null);
  assert.equal(parseActiveSchedule({ eventId: "ev1" }), null);
  assert.equal(parseActiveSchedule({ scheduleId: "d" }), null);
});

test("parseActiveSchedule は名前が無ければメールアドレスを使う", () => {
  const parsed = parseActiveSchedule({ eventId: "e", scheduleId: "s", lockedByEmail: "a@example.com" });
  assert.equal(parsed.lockedByName, "a@example.com");
  assert.equal(parsed.scheduleKey, "e::s");
});

test("テロップ操作なしモードでは対象外", () => {
  const result = evaluateScheduleConflict({ eventId: "ev1", scheduleId: "day2", telopEnabled: false, assignment: assignmentA });
  assert.equal(result.status, "inactive");
});

test("日程が未確定なら対象外", () => {
  const result = evaluateScheduleConflict({ eventId: "ev1", scheduleId: "", telopEnabled: true, assignment: assignmentA });
  assert.equal(result.status, "inactive");
});

test("割り当てが無ければ unassigned", () => {
  const result = evaluateScheduleConflict({ eventId: "ev1", scheduleId: "day1", telopEnabled: true, assignment: null });
  assert.equal(result.status, "unassigned");
});

test("別イベントの割り当ては無視して unassigned", () => {
  const other = parseActiveSchedule({ eventId: "ev2", scheduleId: "day1" });
  const result = evaluateScheduleConflict({ eventId: "ev1", scheduleId: "day1", telopEnabled: true, assignment: other });
  assert.equal(result.status, "unassigned");
  assert.equal(result.assignment, null);
});

test("同じ日程なら aligned", () => {
  const result = evaluateScheduleConflict({ eventId: "ev1", scheduleId: "day1", telopEnabled: true, assignment: assignmentA });
  assert.equal(result.status, "aligned");
});

test("違う日程なら mismatch", () => {
  const result = evaluateScheduleConflict({ eventId: "ev1", scheduleId: "day2", telopEnabled: true, assignment: assignmentA });
  assert.equal(result.status, "mismatch");
  assert.equal(result.selfKey, "ev1::day2");
  assert.equal(result.assignment.lockedByName, "Aさん");
});

test("parseLockResponse は conflict を区別する", () => {
  const ok = parseLockResponse({ success: true, assignment: { eventId: "e", scheduleId: "s" } });
  assert.equal(ok.ok, true);
  assert.equal(ok.assignment.scheduleKey, "e::s");
  const conflict = parseLockResponse({ success: true, conflict: true, assignment: { eventId: "e", scheduleId: "t" } });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.assignment.scheduleKey, "e::t");
  const conflictNoAssignment = parseLockResponse({ success: true, conflict: true, assignment: null });
  assert.equal(conflictNoAssignment.ok, false);
  assert.equal(conflictNoAssignment.assignment, null);
});

test("旧 GAS のエラーを判定できる", () => {
  assert.equal(isLegacyLockedByOtherError(new Error("他のオペレーターがディスプレイを固定しています。 [abc]")), true);
  assert.equal(isLegacyLockedByOtherError(new Error("network")), false);
  assert.equal(isDisplayUnavailableError(new Error("ディスプレイのセッションが有効ではありません。")), true);
});
