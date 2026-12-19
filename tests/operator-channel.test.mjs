import { test } from "node:test";
import assert from "node:assert/strict";

import {
  sanitizePresenceLabel,
  resolveActiveChannel,
  resolveScheduleLabel,
  describeChannelAssignment,
  hasChannelMismatch
} from "../src/lib/operator-channel.js";

const metadata = new Map([
  ["ev::s1", { label: "1日目", eventName: "春" }],
  ["ev::s2", { label: "2日目", eventName: "春" }]
]);
const viewOf = (assignment, scheduleId = "s1") => ({
  state: {
    activeEventId: "ev",
    activeScheduleId: scheduleId,
    currentSchedule: `ev::${scheduleId}`,
    channelAssignment: assignment,
    scheduleMetadata: metadata,
    eventsById: new Map([["ev", { name: "春" }]])
  },
  pageContext: { eventId: "ev", scheduleId, selectionConfirmed: true }
});
const assigned = (scheduleId) => ({ eventId: "ev", scheduleId, scheduleKey: `ev::${scheduleId}`, canonicalScheduleKey: `ev::${scheduleId}` });

test("扱っている日程と、日程の名前", () => {
  const view = viewOf(assigned("s1"));
  assert.deepEqual(
    { eventId: resolveActiveChannel(view).eventId, scheduleId: resolveActiveChannel(view).scheduleId },
    { eventId: "ev", scheduleId: "s1" }
  );
  assert.equal(resolveScheduleLabel(view, "ev::s2"), "2日目");
  assert.equal(resolveScheduleLabel(view, "ev::none", "", "s9"), "s9");
  assert.equal(resolveScheduleLabel(view, "ev::none"), "未選択");
});

test("ディスプレイの割り当ての説明と、扱っている日程との食い違い", () => {
  assert.equal(describeChannelAssignment(viewOf(assigned("s2"))), "「春 / 2日目」");
  assert.equal(hasChannelMismatch(viewOf(assigned("s1"))), false);
  assert.equal(hasChannelMismatch(viewOf(assigned("s2"))), true);
  assert.equal(hasChannelMismatch(viewOf(null)), true);
  assert.equal(describeChannelAssignment(viewOf({ ...assigned("s1"), eventId: "other" })), "");
});

test("在席のラベルは、空白をまとめて :: を使わない形にする", () => {
  assert.equal(sanitizePresenceLabel("  1日目   午前::A "), "1日目 午前／A");
  assert.equal(sanitizePresenceLabel(null), "");
});
