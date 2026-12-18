import { test } from "node:test";
import assert from "node:assert/strict";

import { buildEventCleanupUpdates } from "../scripts/events/panels/event-cleanup.js";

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
    "render/events/ev/sessions/u2"
  ]);
  assert.ok(Object.values(updates).every((value) => value === null));
});

test("buildEventCleanupUpdates: データが無くても GL 設定と質問の状態は削除する", () => {
  assert.deepEqual(buildEventCleanupUpdates({ eventId: "ev" }), {
    "glIntake/events/ev": null,
    "questionStatus/ev": null
  });
});

test("buildEventCleanupUpdates: イベントIDが空ならエラー", () => {
  assert.throws(() => buildEventCleanupUpdates({ eventId: " " }), /イベントID/);
});
