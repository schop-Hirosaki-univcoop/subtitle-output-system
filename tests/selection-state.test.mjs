import { test } from "node:test";
import assert from "node:assert/strict";

import {
  selectionState,
  selectedEvent,
  selectedSchedule,
  canActivatePanel,
  setSelectedEventId,
  setSelectedScheduleId,
  resetSelection
} from "../src/events/selection-state.js";
import { shellState } from "../src/events/shell-state.js";
import { eventsPanelState } from "../src/events/events-panel-state.js";
import { schedulesPanelState } from "../src/events/schedules-panel-state.js";

const EVENTS = [
  { id: "e1", name: "春", scheduleCount: 2, schedules: [{ id: "s1", label: "1日目" }, { id: "s2", label: "2日目" }] },
  { id: "e2", name: "秋", scheduleCount: 0, schedules: [] }
];

test("canActivatePanel は、イベントが要るパネルはイベントを、日程が要るパネルは日程とログインを求める", () => {
  const none = { selectedEventId: "", selectedScheduleId: "", signedIn: true };
  assert.equal(canActivatePanel("events", none), true);
  assert.equal(canActivatePanel("schedules", none), false);
  assert.equal(canActivatePanel("dictionary", none), true);
  const event = { ...none, selectedEventId: "e1" };
  assert.equal(canActivatePanel("schedules", event), true);
  assert.equal(canActivatePanel("operator", event), false);
  assert.equal(canActivatePanel("operator", { ...event, selectedScheduleId: "s1" }), true);
  assert.equal(canActivatePanel("operator", { ...event, selectedScheduleId: "s1", signedIn: false }), false);
});

test("選んでいるものを変えると、選んでいるイベント・日程と、外枠・パネルの表示が自然に変わる（手で合わせない）", () => {
  resetSelection();
  selectionState.events = EVENTS;
  assert.equal(selectedEvent.value, null);
  assert.equal(eventsPanelState.items.length, 2);
  assert.equal(eventsPanelState.selectionNote.visible, true);
  assert.equal(schedulesPanelState.items.length, 0);

  setSelectedEventId(" e1 ");
  assert.equal(selectionState.selectedEventId, "e1");
  assert.equal(selectedEvent.value?.name, "春");
  assert.equal(eventsPanelState.selectedLabel, "春");
  assert.equal(eventsPanelState.selectionNote.visible, false);
  assert.equal(shellState.event?.name, "春");
  assert.equal(schedulesPanelState.items.length, 2);

  setSelectedScheduleId("s2");
  assert.equal(selectedSchedule.value?.label, "2日目");
  assert.equal(shellState.schedule?.label, "2日目");
  assert.equal(schedulesPanelState.selectedLabel, "2日目");

  selectionState.committedScheduleId = "s2";
  selectionState.committedScheduleLabel = "2日目";
  assert.equal(schedulesPanelState.committedLabel, "2日目");

  // 一覧から選んでいるイベントが消えたら、選んでいないことになる
  selectionState.events = [EVENTS[1]];
  assert.equal(selectedEvent.value, null);
  assert.equal(selectedSchedule.value, null);
  assert.equal(shellState.event, null);
  resetSelection();
});

test("表示URLのコピーの結果は、イベントを選んでいるときだけ出す", () => {
  resetSelection();
  selectionState.events = EVENTS;
  shellState.copyResult = "success";
  shellState.copyResultMessage = "コピーしました";
  assert.equal(shellState.copyStatus, "idle");
  setSelectedEventId("e1");
  assert.equal(shellState.copyStatus, "success");
  assert.equal(shellState.copyMessage, "コピーしました");
  shellState.copyResult = "idle";
  shellState.copyResultMessage = "";
  resetSelection();
});

test("進み具合とフローのボタンは、開いているパネルと選んでいるものから決まる", async () => {
  const { activeStage, canUseFlowButton } = await import("../src/events/selection-state.js");
  const { authState } = await import("../src/events/auth-state.js");
  resetSelection();
  authState.user = { uid: "u1" };
  selectionState.events = EVENTS;
  assert.equal(activeStage.value, "events");
  assert.equal(canUseFlowButton({ target: "schedules", from: "events", next: true }), false);
  setSelectedEventId("e1");
  assert.equal(canUseFlowButton({ target: "schedules", from: "events", next: true }), true);
  assert.equal(canUseFlowButton({ target: "events", from: "events", next: false }), false);
  selectionState.eventBatch = new Set(["e2"]);
  assert.equal(canUseFlowButton({ target: "schedules", from: "events", next: true }), false);
  selectionState.eventBatch = new Set();
  selectionState.activePanel = "schedules";
  assert.equal(activeStage.value, "schedules");
  assert.equal(canUseFlowButton({ target: "events", from: "schedules", next: false }), true);
  assert.equal(canUseFlowButton({ target: "operator", from: "schedules", next: true }), false);
  setSelectedScheduleId("s1");
  assert.equal(canUseFlowButton({ target: "operator", from: "schedules", next: true }), true);
  selectionState.activePanel = "dictionary";
  assert.equal(activeStage.value, "tabs");
  selectionState.activePanel = "unknown";
  assert.equal(activeStage.value, "events");
  authState.user = null;
  resetSelection();
});
