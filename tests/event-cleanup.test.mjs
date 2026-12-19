import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildEventCleanupUpdates,
  buildScheduleCleanupUpdates,
  buildGlApplicationCleanupUpdates
} from "../scripts/events/panels/event-cleanup.js";

test("buildEventCleanupUpdates: 紐づくデータを子の場所ごとに削除する", () => {
  const updates = buildEventCleanupUpdates({
    eventId: " ev ",
    glConfig: { slug: "ev-slug" },
    glApplications: { a1: {}, a2: {} },
    glAssignments: { s1: { g1: {}, g2: {} }, s2: { g3: {} } },
    renderBranch: {
      s1: { nowShowing: {} },
      activeSchedule: {},
      sessions: { u1: {}, u2: {} }
    }
  });
  assert.deepEqual(Object.keys(updates).sort(), [
    "displayKeys/ev",
    "glAssignments/ev/s1/g1",
    "glAssignments/ev/s1/g2",
    "glAssignments/ev/s2/g3",
    "glIntake/applications/ev/a1",
    "glIntake/applications/ev/a2",
    "glIntake/events/ev",
    "glIntake/slugIndex/ev-slug",
    "questionStatus/ev",
    "render/events/ev/activeSchedule",
    "render/events/ev/s1",
    "render/events/ev/sessions/u1",
    "render/events/ev/sessions/u2",
    "screens/approved/ev"
  ]);
  assert.ok(Object.values(updates).every((value) => value === null));
});

test("buildEventCleanupUpdates: データが無くても GL 設定・質問の状態・ディスプレイの合言葉と承認は削除する", () => {
  assert.deepEqual(buildEventCleanupUpdates({ eventId: "ev" }), {
    "glIntake/events/ev": null,
    "questionStatus/ev": null,
    "displayKeys/ev": null,
    "screens/approved/ev": null
  });
});

test("buildEventCleanupUpdates: イベントのリンクから投稿された質問と受付記録を削除する", () => {
  const updates = buildEventCleanupUpdates({
    eventId: "ev",
    questionTokens: ["t1", " t2 ", ""],
    normalQuestions: {
      q1: { token: "t1" },
      q2: { token: "t2" },
      q3: { token: "other" },
      q4: {}
    }
  });
  assert.deepEqual(Object.keys(updates).sort(), [
    "displayKeys/ev",
    "glIntake/events/ev",
    "questionIntake/submissions/t1",
    "questionIntake/submissions/t2",
    "questionStatus/ev",
    "questions/normal/q1",
    "questions/normal/q2",
    "screens/approved/ev"
  ]);
});

test("buildEventCleanupUpdates: イベントIDが空ならエラー", () => {
  assert.throws(() => buildEventCleanupUpdates({ eventId: " " }), /イベントID/);
});

test("buildScheduleCleanupUpdates: 日程に紐づくデータを削除し、表示中なら activeSchedule も消す", () => {
  const updates = buildScheduleCleanupUpdates({
    eventId: "ev",
    scheduleId: " s1 ",
    activeSchedule: { scheduleId: "s1", eventId: "ev" },
    glAssignments: { g1: {}, g2: {} },
    questionTokens: ["t1"],
    normalQuestions: { q1: { token: "t1" }, q2: { token: "t2" } }
  });
  assert.deepEqual(Object.keys(updates).sort(), [
    "glAssignments/ev/s1/g1",
    "glAssignments/ev/s1/g2",
    "glIntake/events/ev/scheduleTeams/s1",
    "glIntake/events/ev/schedules/s1",
    "questionIntake/submissions/t1",
    "questionStatus/ev/s1",
    "questions/normal/q1",
    "render/events/ev/activeSchedule",
    "render/events/ev/s1"
  ]);
  assert.ok(Object.values(updates).every((value) => value === null));
});

test("buildScheduleCleanupUpdates: ほかの日程を表示中なら activeSchedule は消さない", () => {
  const updates = buildScheduleCleanupUpdates({
    eventId: "ev",
    scheduleId: "s1",
    activeSchedule: { scheduleId: "s2" }
  });
  assert.equal("render/events/ev/activeSchedule" in updates, false);
  assert.throws(() => buildScheduleCleanupUpdates({ eventId: "ev", scheduleId: "" }), /日程ID/);
});

test("buildGlApplicationCleanupUpdates: 応募と日程ごとの割り当てを削除する", () => {
  const updates = buildGlApplicationCleanupUpdates({
    eventId: " ev ",
    applicationId: "a1",
    assignmentEntry: { fallback: null, schedules: new Map([["s1", {}], ["s2", {}]]) }
  });
  assert.deepEqual(updates, {
    "glIntake/applications/ev/a1": null,
    "glAssignments/ev/s1/a1": null,
    "glAssignments/ev/s2/a1": null
  });
});

test("buildGlApplicationCleanupUpdates: 旧形式の割り当ては、丸ごとではなく項目ごとに削除する", () => {
  const updates = buildGlApplicationCleanupUpdates({
    eventId: "ev",
    applicationId: "a1",
    assignmentEntry: { fallback: { status: "assigned" }, schedules: new Map([["s1", {}]]) }
  });
  assert.equal("glAssignments/ev/a1" in updates, false);
  assert.equal(updates["glAssignments/ev/a1/status"], null);
  assert.equal(updates["glAssignments/ev/a1/teamId"], null);
  assert.equal(updates["glAssignments/ev/a1/schedules"], null);
  assert.equal(updates["glAssignments/ev/a1/s1"], null);
  assert.equal(updates["glAssignments/ev/s1/a1"], null);
});

test("buildGlApplicationCleanupUpdates: イベントIDか応募IDが空ならエラー", () => {
  assert.throws(() => buildGlApplicationCleanupUpdates({ eventId: "", applicationId: "a1" }));
  assert.throws(() => buildGlApplicationCleanupUpdates({ eventId: "ev", applicationId: " " }));
});
