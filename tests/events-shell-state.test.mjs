import { test } from "node:test";
import assert from "node:assert/strict";

import { computeShellState, isScheduleSelectionCommitted } from "../src/events/shell-state.js";

const base = {
  activePanel: "events",
  signedIn: true,
  event: null,
  schedule: null,
  eventCommitted: false,
  scheduleCommitted: false,
  canActivate: (panel) => !["schedules", "gl", "operator"].includes(panel)
};
const byId = (list) => Object.fromEntries(list.map((item) => [item.id, item]));

test("共通のツールは、イベントを選ばなくても押せる", () => {
  const state = computeShellState(base);
  const shared = byId(state.sharedTools);
  assert.equal(shared["gl-faculties"].enabled, true);
  assert.equal(shared.dictionary.enabled, true);
  assert.equal(shared.pickup.enabled, true);
  assert.equal(shared.logs.enabled, true);
  const eventTools = byId(state.eventTools);
  assert.equal(eventTools.gl.enabled, false);
  assert.equal(eventTools.operator.enabled, false);
});

test("ログインしていなければ、どのツールも押せない", () => {
  const state = computeShellState({ ...base, signedIn: false });
  assert.equal([...state.eventTools, ...state.sharedTools].some((tool) => tool.enabled), false);
});

test("イベントを確定すると GL リストが押せる。日程まで選ぶとテロップ操作も押せる", () => {
  const event = { id: "ev", name: "イベント", scheduleCount: 2 };
  const withEvent = computeShellState({ ...base, event, eventCommitted: true, canActivate: (p) => p !== "operator" });
  assert.equal(byId(withEvent.eventTools).gl.enabled, true);
  assert.equal(byId(withEvent.eventTools).operator.enabled, false);
  const withSchedule = computeShellState({
    ...base,
    event,
    schedule: { id: "s1", label: "1日目", rangeText: "10:00〜12:00", location: " 会場 " },
    eventCommitted: true,
    scheduleCommitted: true,
    canActivate: () => true
  });
  assert.equal(byId(withSchedule.eventTools).operator.enabled, true);
  assert.deepEqual(withSchedule.schedule, { label: "1日目", rangeText: "10:00〜12:00", location: "会場" });
  assert.deepEqual(withSchedule.event, { name: "イベント", scheduleCount: 2 });
});

test("ステップ：進み具合を示し、選んだ所までは押して戻れる。ツールを開いているときは、どのステップも光らせない", () => {
  const event = { id: "ev", name: "イベント", schedules: [{}, {}, {}] };
  const onSchedules = computeShellState({ ...base, activePanel: "schedules", event, canActivate: () => true });
  const steps = byId(onSchedules.steps);
  assert.equal(steps.events.complete, true);
  assert.equal(steps.events.enabled, true);
  assert.equal(steps.schedules.active, true);
  assert.equal(steps.schedules.enabled, false, "今いるステップは押せない");
  assert.equal(onSchedules.event.scheduleCount, 3);

  const onTool = computeShellState({ ...base, activePanel: "dictionary", event, canActivate: () => true });
  assert.equal(onTool.steps.some((step) => step.active), false);
  assert.equal(byId(onTool.sharedTools).dictionary.active, true);
  assert.equal(byId(onTool.sharedTools).dictionary.enabled, false, "今開いているツールは押せない");
});

test("日程の確定：確定した日程があり、選んでいる日程がそれと同じときだけ確定している", () => {
  assert.equal(isScheduleSelectionCommitted("s1", "s1"), true);
  assert.equal(isScheduleSelectionCommitted(" s1 ", "s1"), true);
  // 確定したあとで別の日程を選んだ
  assert.equal(isScheduleSelectionCommitted("s1", "s2"), false);
  // まだ確定していない
  assert.equal(isScheduleSelectionCommitted("", "s1"), false);
  assert.equal(isScheduleSelectionCommitted("", ""), false);
});
