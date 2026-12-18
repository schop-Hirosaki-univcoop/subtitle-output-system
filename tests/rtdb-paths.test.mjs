import { test } from "node:test";
import assert from "node:assert/strict";

import {
  isUsableKey,
  requireKey,
  questionIntakeEventPath,
  questionIntakeSchedulePath,
  questionIntakeScheduleTokenPath,
  questionIntakeSubmissionPath,
  normalQuestionPath,
  pickupQuestionPath,
  questionStatusSchedulePath,
  questionStatusEntryPath,
  glAssignmentPath,
  glLegacyAssignmentFieldPath,
  renderSchedulePath,
  activeSchedulePath,
  displaySessionPath,
  operatorPresenceEntryPath,
  dictionaryEntryPath
} from "../scripts/shared/rtdb-paths.js";
import { getQuestionStatusPath, getRenderStatePath } from "../scripts/shared/channel-paths.js";

test("isUsableKey: 空と、Firebase のキーに使えない文字を含む値は使えない", () => {
  assert.equal(isUsableKey("evt_abc"), true);
  assert.equal(isUsableKey(" evt "), true);
  for (const value of ["", "  ", null, undefined, "a/b", "a.b", "a#b", "a$b", "a[b", "a]b"]) {
    assert.equal(isUsableKey(value), false, String(value));
  }
});

test("requireKey: 前後の空白を除いて返し、使えない値ならエラー", () => {
  assert.equal(requireKey(" evt ", "eventId"), "evt");
  assert.throws(() => requireKey("", "eventId"), /eventId/);
  assert.throws(() => requireKey("a/b", "eventId"), /eventId/);
});

test("パス: 各区切りを前後の空白を除いて組み立てる", () => {
  assert.equal(questionIntakeEventPath(" ev "), "questionIntake/events/ev");
  assert.equal(questionIntakeSchedulePath("ev", "s1"), "questionIntake/schedules/ev/s1");
  assert.equal(questionIntakeScheduleTokenPath("ev", "s1"), "questionIntake/scheduleTokens/ev/s1");
  assert.equal(questionIntakeSubmissionPath("tok", "q1"), "questionIntake/submissions/tok/q1");
  assert.equal(normalQuestionPath("q1"), "questions/normal/q1");
  assert.equal(pickupQuestionPath("p1"), "questions/pickup/p1");
  assert.equal(glAssignmentPath("ev", "s1", "g1"), "glAssignments/ev/s1/g1");
  assert.equal(glLegacyAssignmentFieldPath("ev", "g1", "status"), "glAssignments/ev/g1/status");
  assert.equal(activeSchedulePath("ev"), "render/events/ev/activeSchedule");
  assert.equal(displaySessionPath("ev", "u1"), "render/events/ev/sessions/u1");
  assert.equal(operatorPresenceEntryPath("ev", "sess"), "operatorPresence/ev/sess");
  assert.equal(dictionaryEntryPath("d1"), "dictionary/d1");
});

test("パス: キーが空なら、親の場所を返さずにエラー（親ごと消す・ルートに書く事故を防ぐ）", () => {
  assert.throws(() => questionIntakeEventPath(""));
  assert.throws(() => questionIntakeSchedulePath("ev", ""));
  assert.throws(() => normalQuestionPath(undefined));
  assert.throws(() => glAssignmentPath("ev", "s1", " "));
  assert.throws(() => displaySessionPath("ev", ""));
  assert.throws(() => operatorPresenceEntryPath("", "sess"));
});

test("パス: 日程の質問の状態と表示データは、channel-paths.js と同じく日程IDを正規化する", () => {
  assert.equal(questionStatusSchedulePath("ev", "s1"), getQuestionStatusPath("ev", false, "s1"));
  assert.equal(questionStatusSchedulePath("ev", ""), getQuestionStatusPath("ev", false, ""));
  assert.equal(questionStatusEntryPath("ev", "", "q1"), `${getQuestionStatusPath("ev", false, "")}/q1`);
  assert.equal(`${renderSchedulePath("ev", "")}/state`, getRenderStatePath("ev", ""));
  assert.equal(`${renderSchedulePath(" ev ", "s1")}/state`, getRenderStatePath("ev", "s1"));
});
