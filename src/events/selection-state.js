// selection-state.js: events の画面の「選んでいるもの」の状態です。イベントの一覧・選んでいるイベントと日程・
// 一覧で一緒に選んでいるもの・確定したもの・開いているパネル。1つの事実はここ1か所に置き、
// ほかの表示（外枠・イベントと日程のパネル）は、ここから computed で求める（shell-state.js・events-panel-state.js・schedules-panel-state.js）。
// 中の配列とオブジェクトは見張らない（shallowReactive）。書き換えるときは、いつも新しい配列・Set を入れる。
import { shallowReactive, computed } from "vue";
import { PANEL_CONFIG } from "../../scripts/events/config.js";
import { ensureString } from "../../scripts/shared/text.js";
import { authState } from "./auth-state.js";

export const selectionState = shallowReactive({
  /** イベントの一覧（各イベントの schedules に日程の一覧） */
  events: [],
  selectedEventId: "",
  /** 一覧で一緒に選んでいるイベント（list-selection.js） */
  eventBatch: new Set(),
  selectedScheduleId: "",
  scheduleBatch: new Set(),
  /** イベントを確定したか（「次へ」で日程へ進んだ） */
  eventCommitted: false,
  /** テロップ操作に使うと確定した日程 */
  committedScheduleId: "",
  committedScheduleLabel: "",
  /** 開いているパネル（PANEL_CONFIG のキー） */
  activePanel: "events",
  /** 日程を確定してテロップ操作へ進む途中の行き先（在席に選んでいる日程を書くため。進み終えると ""） */
  pendingTarget: ""
});

/** 開いているパネル（PANEL_CONFIG に無ければイベント） */
export const activePanel = computed(() => (PANEL_CONFIG[selectionState.activePanel] ? selectionState.activePanel : "events"));

/** 進み具合（events・schedules・tabs。開いているパネルから求める） */
export const activeStage = computed(() => PANEL_CONFIG[activePanel.value].stage);

/**
 * フローの「前へ」「確定」のボタンを押せるか。行き先を開けて、今いるパネルでないとき。
 * 「確定」は、一覧で2件以上を選んでいる（一緒に選んでいるものがある）と、どれで進むのか分からないので押せない。
 * @param {{ target: string, from: "events" | "schedules", next: boolean }} button
 */
export function canUseFlowButton({ target, from, next }) {
  if (!target || target === activePanel.value || !canActivatePanelNow(target)) return false;
  const batch = from === "events" ? selectionState.eventBatch : selectionState.scheduleBatch;
  return !(next && batch.size > 0);
}

/** 選んでいるイベント（一覧に無ければ null） */
export const selectedEvent = computed(() => {
  const id = selectionState.selectedEventId;
  return id ? selectionState.events.find((event) => event.id === id) || null : null;
});

/** 選んでいるイベントの日程の一覧 */
export const eventSchedules = computed(() => {
  const schedules = selectedEvent.value?.schedules;
  return Array.isArray(schedules) ? schedules : [];
});

/** 選んでいる日程（一覧に無ければ null） */
export const selectedSchedule = computed(() => {
  const id = selectionState.selectedScheduleId;
  return id ? eventSchedules.value.find((schedule) => schedule.id === id) || null : null;
});

/**
 * パネルを開けるか。イベントが要るパネルはイベントを、日程が要るパネルは日程とログインを選んでいるとき。
 * @param {string} panel
 * @param {{ selectedEventId: string, selectedScheduleId: string, signedIn: boolean }} input
 */
export function canActivatePanel(panel, { selectedEventId, selectedScheduleId, signedIn }) {
  const rules = PANEL_CONFIG[panel] || PANEL_CONFIG.events;
  if (rules.requireEvent && !selectedEventId) return false;
  if (rules.requireSchedule && (!selectedScheduleId || !signedIn)) return false;
  return true;
}

/** 今の状態で、そのパネルを開けるか */
export function canActivatePanelNow(panel) {
  return canActivatePanel(panel, {
    selectedEventId: selectionState.selectedEventId,
    selectedScheduleId: selectionState.selectedScheduleId,
    signedIn: Boolean(authState.user)
  });
}

/** 選ぶイベントを入れる（前後の空白を除く） */
export function setSelectedEventId(value) {
  selectionState.selectedEventId = ensureString(value);
}

/** 選ぶ日程を入れる（前後の空白を除く） */
export function setSelectedScheduleId(value) {
  selectionState.selectedScheduleId = ensureString(value);
}

/** はじめの状態に戻す（ログアウトしたとき） */
export function resetSelection() {
  Object.assign(selectionState, {
    events: [],
    selectedEventId: "",
    eventBatch: new Set(),
    selectedScheduleId: "",
    scheduleBatch: new Set(),
    eventCommitted: false,
    committedScheduleId: "",
    committedScheduleLabel: "",
    activePanel: "events",
    pendingTarget: ""
  });
}
