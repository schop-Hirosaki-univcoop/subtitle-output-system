// presence-state.js: 選んでいるイベントのオペレーターの在席と、自分の在席に書く中身です。
// 購読と書き込みは src/composables/useHostPresence.js（EventsApp.vue が使う）。
import { shallowReactive, computed } from "vue";
import { authState } from "./auth-state.js";
import { selectionState, selectedEvent, eventSchedules } from "./selection-state.js";
import { isScheduleSelectionCommitted } from "./shell-state.js";
import { normalizeOperatorPresence, buildHostPresence } from "../lib/presence-entries.js";

export const presenceState = shallowReactive({
  /** 購読しているイベント */
  eventId: "",
  /** 届いた在席（operatorPresence/{eventId}）。届く前は null */
  raw: null,
  /** 自分の在席の sessionId（書いていなければ ""） */
  sessionId: ""
});

/** 選んでいるイベントの在席（画面で使う形。名前順） */
export const operatorPresenceEntries = computed(() =>
  presenceState.eventId && presenceState.eventId === selectionState.selectedEventId
    ? normalizeOperatorPresence(presenceState.raw, presenceState.eventId, eventSchedules.value, authState.user?.uid)
    : []
);

/** 自分の在席に書く中身（書かないときは null） */
export const desiredHostPresence = computed(() =>
  buildHostPresence({
    user: authState.user,
    event: selectedEvent.value,
    eventCommitted: selectionState.eventCommitted,
    schedules: eventSchedules.value,
    selectedScheduleId: selectionState.selectedScheduleId,
    committedScheduleId: selectionState.committedScheduleId,
    committedScheduleLabel: selectionState.committedScheduleLabel,
    scheduleCommitted: isScheduleSelectionCommitted(selectionState.committedScheduleId, selectionState.selectedScheduleId),
    pendingTarget: selectionState.pendingTarget,
    sessionId: presenceState.sessionId
  })
);
