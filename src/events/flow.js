// flow.js: events の画面の流れです。ログインしたときの読み込み、イベントと日程を選んで確定して進むこと、
// イベント・日程の追加・編集・削除のダイアログ、パネルの切り替え。状態は selection-state.js などにあり、ここは操作だけを持つ。
// 読み書きは src/services、知らせは flow-alert.js、確認は confirm.js。
import { computed, effectScope, onScopeDispose, watch } from "vue";
import { ensureString } from "../../scripts/shared/text.js";
import { goToLogin } from "../../scripts/shared/routes.js";
import { appendAuthDebugLog, replayAuthDebugLog } from "../../scripts/shared/auth-debug-log.js";
import { LoadingTracker } from "../lib/loading-tracker.js";
import { isPermissionError } from "../lib/auth-session.js";
import { resolveScheduleFormValues } from "../lib/schedule-form.js";
import { findAssignedSchedule, findScheduleByIdOrAlias } from "../lib/presence-entries.js";
import { startEventsAuthSession, ensureEventsAdmin, signOutQuietly } from "../services/events-auth.js";
import { eventsApi } from "../services/gas-api.js";
import { fetchEventList, createEvent, renameEvent, deleteEvent } from "../services/events-data.js";
import { createSchedule, updateSchedule, deleteSchedule } from "../services/schedules-data.js";
import { authState, markSessionReady } from "./auth-state.js";
import { PANEL_CONFIG } from "./panel-config.js";
import {
  selectionState,
  selectedEvent,
  selectedSchedule,
  eventSchedules,
  canActivatePanelNow,
  setSelectedEventId,
  setSelectedScheduleId,
  resetSelection
} from "./selection-state.js";
import { dialogState, openDialog, closeDialog } from "./dialog-state.js";
import { showFlowAlert, clearFlowAlert } from "./flow-alert.js";
import { confirmDialog } from "./confirm.js";
import { eventsPanelState } from "./events-panel-state.js";
import { schedulesPanelState } from "./schedules-panel-state.js";
import { eventDialogState, prepareEventDialog } from "./event-dialog-state.js";
import {
  scheduleDialogState,
  prepareScheduleDialog,
  collectLocationOptions,
  normalizeDateInputValue,
  formatDateKey
} from "./schedule-dialog-state.js";
import { selectionIds, toggleSelection } from "./list-selection.js";
import { operatorPresenceEntries } from "./presence-state.js";
import { claimForNavigation, resetConflict } from "./schedule-conflict.js";
import { promptFullscreenOnLogin } from "./fullscreen.js";
import { promptInternalStaffRegistration } from "./internal-staff-registration.js";
import { preloadOperatorEmbed } from "./operator-embed.js";

const EVENT_DIALOG_ID = "flow-event-dialog";
const SCHEDULE_DIALOG_ID = "flow-schedule-dialog";
/** 日程を確定してテロップ操作へ進む途中の行き先を、残しておく長さ（在席に選んでいる日程を書くため） */
const PENDING_TARGET_MS = 5_000;
const CUE_MS = 600;

// --- 読み込み中の表示 ---

const eventsLoading = new LoadingTracker({
  onChange: ({ active, message }) => {
    eventsPanelState.loading.active = Boolean(active);
    eventsPanelState.loading.message = active ? message || "" : "";
  }
});
const schedulesLoading = new LoadingTracker({
  onChange: ({ active, message }) => {
    schedulesPanelState.loading.active = Boolean(active);
    schedulesPanelState.loading.message = active ? message || "" : "";
  }
});

// --- 日程のダイアログの初めの値に使う、前に使った場所と時刻 ---

const scheduleMemory = { locations: new Set(), location: "", start: "", end: "" };

function extractTimePart(value) {
  return ensureString(value).trim().match(/(\d{2}:\d{2})/)?.[1] || "";
}

function rememberScheduleLocation(value) {
  const location = ensureString(value).trim();
  scheduleMemory.location = location;
  if (location) scheduleMemory.locations.add(location);
}

function rememberScheduleTimes(start, end) {
  scheduleMemory.start = extractTimePart(start) || scheduleMemory.start;
  scheduleMemory.end = extractTimePart(end) || scheduleMemory.end;
}

// --- 登録イベント数（ヘッダーのログイン中の人の下）とタブの題 ---

/** 「登録イベント数: N件」（無ければ ""） */
export const eventCountNote = computed(() => (selectionState.events.length > 0 ? `登録イベント数: ${selectionState.events.length}件` : ""));

// --- パネルの切り替え ---

let pendingTimer = 0;

function setPendingTarget(target) {
  clearTimeout(pendingTimer);
  selectionState.pendingTarget = target;
}

/** 選ぶよう促す：案内を少しの間光らせ、一覧までスクロールする */
export function revealEventSelectionCue() {
  eventsPanelState.selectionNote.highlight = true;
  setTimeout(() => {
    eventsPanelState.selectionNote.highlight = false;
  }, CUE_MS);
  document.getElementById("flow-event-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function revealScheduleSelectionCue() {
  schedulesPanelState.selectionNote.highlight = true;
  setTimeout(() => {
    schedulesPanelState.selectionNote.highlight = false;
  }, CUE_MS);
  document.getElementById("flow-schedule-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * パネルを開く。開くのに要るもの（イベント・日程）を選んでいなければ、それを選ぶパネルへ戻して促す。
 * 開いたら、パネルの枠にフォーカスを入れる（ダイアログが開いていなければ）。
 */
export function showPanel(panel) {
  const target = PANEL_CONFIG[panel] ? panel : "events";
  const config = PANEL_CONFIG[target];
  if (config.requireEvent && !selectionState.selectedEventId) {
    revealEventSelectionCue();
    selectionState.activePanel = "events";
    return;
  }
  if (config.requireSchedule && !selectionState.selectedScheduleId) {
    revealScheduleSelectionCue();
    selectionState.activePanel = selectionState.selectedEventId ? "schedules" : "events";
    return;
  }
  selectionState.activePanel = target;
  requestAnimationFrame(() => {
    if (!dialogState.activeId) document.getElementById("flow-stage-panels")?.focus();
  });
}

// --- 確定した日程 ---

/** テロップ操作に使う日程を確定する（"" で外す）。在席・競合・テロップ操作の文脈は、これを見張って合わせ直す */
export function setCommittedSchedule(scheduleId, { schedule = null } = {}) {
  const id = ensureString(scheduleId);
  const resolved = id && schedule?.id === id ? schedule : findScheduleByIdOrAlias(eventSchedules.value, id);
  selectionState.committedScheduleId = id;
  selectionState.committedScheduleLabel = id ? ensureString(resolved?.label) || id : "";
}

// --- 選ぶ ---

/** 選んでいる日程を、一覧にあるものに合わせる（無くなっていれば外し、確定していたなら確定も外す） */
function ensureSelectedSchedule(preferredId = "") {
  const desired = preferredId || selectionState.selectedScheduleId;
  if (desired && eventSchedules.value.some((schedule) => schedule.id === desired)) {
    setSelectedScheduleId(desired);
    return;
  }
  const previous = selectionState.selectedScheduleId;
  setSelectedScheduleId("");
  if (previous && previous === selectionState.committedScheduleId) setCommittedSchedule("");
}

/**
 * 選んでいるものが変わったあとで、日程の選択を合わせ、開いているパネルを開き直す（開けなくなっていれば戻す）。
 * 選択が変わりうる経路（選ぶ・読み込む）は、すべてこれを通す（経路ごとに違うと、古いまま残るため。B15 など）
 */
function afterSelectionChange(preferredScheduleId = "") {
  eventsPanelState.ready = true;
  ensureSelectedSchedule(preferredScheduleId);
  rememberScheduleLocation(selectedSchedule.value?.location);
  schedulesPanelState.ready = true;
  showPanel(selectionState.activePanel);
}

export function selectEvent(eventId) {
  const id = ensureString(eventId);
  if (id && !selectionState.events.some((event) => event.id === id)) return;
  const changed = selectionState.selectedEventId !== id;
  setSelectedEventId(id);
  if (changed) {
    selectionState.eventCommitted = false;
    setCommittedSchedule("");
  }
  afterSelectionChange();
}

export function selectSchedule(scheduleId) {
  const id = ensureString(scheduleId);
  if (id && !eventSchedules.value.some((schedule) => schedule.id === id)) return;
  setSelectedScheduleId(id);
  rememberScheduleLocation(selectedSchedule.value?.location);
  rememberScheduleTimes(selectedSchedule.value?.startAt, selectedSchedule.value?.endAt);
  afterSelectionChange();
}

/** 一覧で行を押したとき・↑↓ で動かしたとき：それだけを選ぶ */
export function selectOnlyEvent(eventId) {
  selectionState.eventBatch = new Set();
  selectEvent(eventId);
}

export function selectOnlySchedule(scheduleId) {
  selectionState.scheduleBatch = new Set();
  selectSchedule(scheduleId);
}

/** チェック・Ctrl/⌘+クリック・Space：選択に足す・外す（list-selection.js） */
export function toggleEventSelected(eventId, checked) {
  const next = toggleSelection({ selectedId: selectionState.selectedEventId, batch: selectionState.eventBatch, id: eventId, checked });
  selectionState.eventBatch = new Set(next.batch);
  if (next.selectedId !== selectionState.selectedEventId) selectEvent(next.selectedId);
}

export function toggleScheduleSelected(scheduleId, checked) {
  const next = toggleSelection({
    selectedId: selectionState.selectedScheduleId,
    batch: selectionState.scheduleBatch,
    id: scheduleId,
    checked
  });
  selectionState.scheduleBatch = new Set(next.batch);
  if (next.selectedId !== selectionState.selectedScheduleId) selectSchedule(next.selectedId);
}

/** 一覧の外（パネル）にフォーカスがあるときの ↑↓ で、選択を1つ動かす（並びは画面と同じ） */
function moveSelection(ids, currentId, delta, select, optionPrefix) {
  if (!ids.length) return false;
  const index = ids.indexOf(currentId);
  const nextId = ids[index < 0 ? 0 : Math.min(ids.length - 1, Math.max(0, index + delta))];
  select(nextId);
  requestAnimationFrame(() => document.getElementById(`${optionPrefix}${nextId}`)?.focus());
  return true;
}

export function moveEventSelection(delta) {
  return moveSelection(selectionState.events.map((event) => event.id), selectionState.selectedEventId, delta, selectOnlyEvent, "flow-event-option-");
}

export function moveScheduleSelection(delta) {
  return moveSelection(
    schedulesPanelState.items.map((item) => item.id),
    selectionState.selectedScheduleId,
    delta,
    selectOnlySchedule,
    "flow-schedule-option-"
  );
}

// --- 確定して進む ---

/** イベントを確定する（日程へ進むとき）。登録されていなければ、内部スタッフの登録を出す */
function confirmEventSelection() {
  const eventId = selectionState.selectedEventId;
  if (!eventId) return false;
  selectionState.eventCommitted = true;
  promptInternalStaffRegistration(eventId);
  return true;
}

/**
 * フローの「前へ」「確定」と、一覧の Enter。日程の管理で「確定」したら、その日程をテロップ操作に使うものとして確定し、
 * ディスプレイの割り当てを頼んでから進む（ほかの人が別の日程を出していれば、競合のダイアログで決めてもらってから。schedule-conflict.js）。
 * @param {string} target 行き先のパネル
 * @param {string} [originPanel] 押したボタンのあるパネル
 */
export async function goToPanel(target, originPanel = "") {
  const panel = PANEL_CONFIG[target] ? target : "events";
  setPendingTarget("");
  if (panel === "operator" && originPanel === "schedules" && selectionState.selectedEventId) {
    if (!selectionState.selectedScheduleId) return;
    setPendingTarget(panel);
    setCommittedSchedule(selectionState.selectedScheduleId, { schedule: selectedSchedule.value });
    if (!(await claimForNavigation({ target: panel, originPanel }))) return;
  }
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => {
    selectionState.pendingTarget = "";
  }, PENDING_TARGET_MS);
  if (panel === "schedules" && !confirmEventSelection()) return;
  showPanel(panel);
}

export function confirmEventFromList(eventId) {
  selectOnlyEvent(eventId);
  if (confirmEventSelection()) void goToPanel("schedules");
}

export function confirmScheduleFromList(scheduleId) {
  selectOnlySchedule(scheduleId);
  if (selectionState.selectedScheduleId) void goToPanel("operator", "schedules");
}

/** 競合のダイアログで「ディスプレイの日程に合わせる」：その日程を選んで確定する */
export function followDisplaySchedule(schedule) {
  if (selectionState.selectedScheduleId !== schedule.id) selectSchedule(schedule.id);
  setCommittedSchedule(schedule.id, { schedule });
}

/** サイドバーの「テロップ操作の日程へ移動」：確定した日程（無ければ自分の在席の日程）を選んでテロップ操作へ */
export function navigateToTelopSchedule() {
  if (!selectionState.selectedEventId) {
    showPanel("events");
    revealEventSelectionCue();
    return;
  }
  let targetId = selectionState.committedScheduleId;
  if (!targetId) {
    const assignment = findAssignedSchedule(
      operatorPresenceEntries.value,
      eventSchedules.value,
      authState.user?.uid,
      selectionState.selectedEventId
    );
    const assigned = assignment?.scheduleId ? assignment.schedule || findScheduleByIdOrAlias(eventSchedules.value, assignment.scheduleId) : null;
    targetId = ensureString(assigned?.id);
  }
  const schedule = targetId ? findScheduleByIdOrAlias(eventSchedules.value, targetId) : null;
  if (!schedule) {
    showPanel(canActivatePanelNow("schedules") ? "schedules" : "events");
    revealScheduleSelectionCue();
    return;
  }
  if (schedule.id !== selectionState.selectedScheduleId) selectSchedule(schedule.id);
  if (canActivatePanelNow("operator")) showPanel("operator");
}

// --- 読み込む ---

/** イベントの一覧（日程つき）を読み直し、選んでいるものを一覧に合わせる（消えていれば外す） */
export async function loadEvents() {
  const events = await fetchEventList();
  const previousEventId = selectionState.selectedEventId;
  const previousScheduleId = selectionState.selectedScheduleId;
  selectionState.events = events;
  // 日程のダイアログの「場所」の候補（前に使った場所は変えない）
  events.forEach((event) =>
    (event.schedules || []).forEach((schedule) => {
      const location = ensureString(schedule?.location).trim();
      if (location) scheduleMemory.locations.add(location);
    })
  );
  setSelectedEventId(previousEventId && events.some((event) => event.id === previousEventId) ? previousEventId : "");
  afterSelectionChange(previousScheduleId);
  return events;
}

export async function refreshEvents() {
  if (eventsPanelState.refreshing || !eventsPanelState.canRefresh) return;
  eventsPanelState.refreshing = true;
  eventsLoading.begin("イベント情報を再読み込みしています…");
  try {
    await loadEvents();
  } catch (error) {
    console.error("イベントを読み直せませんでした", error);
    showFlowAlert(error?.message || "イベントの再読み込みに失敗しました。");
  } finally {
    eventsLoading.end();
    eventsPanelState.refreshing = false;
  }
}

export async function refreshSchedules() {
  if (schedulesPanelState.refreshing || !schedulesPanelState.canRefresh) return;
  if (!selectionState.selectedEventId) {
    revealEventSelectionCue();
    return;
  }
  schedulesPanelState.refreshing = true;
  schedulesLoading.begin("日程情報を再読み込みしています…");
  try {
    await loadEvents();
  } catch (error) {
    console.error("日程を読み直せませんでした", error);
    showFlowAlert(error?.message || "日程の再読み込みに失敗しました。");
  } finally {
    schedulesLoading.end();
    schedulesPanelState.refreshing = false;
  }
}

// --- イベントの追加・編集・削除 ---

export function openEventDialog({ mode = "create", event = null } = {}) {
  prepareEventDialog({ mode, event });
  openDialog(EVENT_DIALOG_ID);
}

export function closeEventDialog() {
  closeDialog(EVENT_DIALOG_ID);
}

export function editSelectedEvent() {
  if (selectedEvent.value) openEventDialog({ mode: "edit", event: selectedEvent.value });
}

/** イベントの追加・編集のダイアログで保存したとき。一覧を読み直して、そのイベントを選ぶ */
export async function submitEventDialog() {
  const state = eventDialogState;
  if (state.saving) return;
  state.saving = true;
  state.error = "";
  const editing = state.mode === "edit";
  const name = state.name;
  eventsLoading.begin(editing ? "イベントを更新しています…" : "イベントを追加しています…");
  try {
    const eventId = editing
      ? (await renameEvent(state.eventId, name), state.eventId)
      : await createEvent(name, selectionState.events.map((event) => event.id));
    await loadEvents();
    selectEvent(eventId);
    showFlowAlert(`イベント「${name.trim()}」を${editing ? "更新" : "追加"}しました。`, "success");
    closeEventDialog();
  } catch (error) {
    console.error("イベントを保存できませんでした", error);
    state.error = error?.message || "イベントの保存に失敗しました。";
  } finally {
    eventsLoading.end();
    state.saving = false;
  }
}

/** 確認してから、イベントと、その日程・質問フォームのリンク・関連データを削除する */
async function deleteEventWithConfirm(event) {
  const label = event?.name || event?.id;
  const confirmed = await confirmDialog({
    title: "イベントの削除",
    description: `イベント「${label}」と、その日程・質問フォームのリンクをすべて削除します。よろしいですか？`,
    confirmLabel: "削除する",
    cancelLabel: "キャンセル",
    tone: "danger"
  });
  if (!confirmed) return;
  eventsLoading.begin(`イベント「${label}」を削除しています…`);
  try {
    const { cleanedUp } = await deleteEvent(event.id);
    await loadEvents();
    showFlowAlert(
      cleanedUp
        ? `イベント「${label}」を削除しました。`
        : `イベント「${label}」を削除しました。GL の応募などの関連データの一部は削除できませんでした。`,
      cleanedUp ? "success" : "warning"
    );
  } finally {
    eventsLoading.end();
  }
}

export function deleteSelectedEvent() {
  if (!selectedEvent.value) return;
  deleteEventWithConfirm(selectedEvent.value).catch((error) => {
    console.error("イベントを削除できませんでした", error);
    showFlowAlert(error?.message || "イベントの削除に失敗しました。");
  });
}

/**
 * 一覧で2件以上選んでいるイベントを、まとめて確認してから1件ずつ削除する。
 * 選択中のイベントが削除されても、ここでは選択を外さない（読み直したときに、一覧から消えたものとして外れる）
 */
export async function deleteSelectedEvents() {
  const events = selectionIds(selectionState.selectedEventId, selectionState.eventBatch)
    .map((id) => selectionState.events.find((event) => event.id === id))
    .filter(Boolean);
  if (events.length < 2) return;
  const confirmed = await confirmDialog({
    title: "選択したイベントを削除",
    description: `${events.length}件のイベントを削除します。よろしいですか？`,
    confirmLabel: "削除する",
    cancelLabel: "キャンセル"
  });
  if (!confirmed) return;
  selectionState.eventBatch = new Set();
  const failures = [];
  eventsLoading.begin(`${events.length}件のイベントを削除しています…`);
  for (const event of events) {
    try {
      await deleteEvent(event.id);
    } catch (error) {
      console.error("イベントを削除できませんでした", { eventId: event.id, error });
      failures.push(event.name || event.id);
    }
  }
  try {
    await loadEvents();
  } catch (error) {
    console.error("イベントを読み直せませんでした", error);
  } finally {
    eventsLoading.end();
  }
  const deleted = events.length - failures.length;
  showFlowAlert(
    failures.length
      ? `${deleted}件のイベントを削除しました。次のイベントは削除できませんでした: ${failures.join("、")}`
      : `${deleted}件のイベントを削除しました。`,
    failures.length ? "warning" : "success"
  );
}

// --- 日程の追加・編集・削除 ---

/** 日程のダイアログを開く。追加なら、前に使った場所・日付・時刻を初めの値にする（無ければ選んでいる日程から） */
export function openScheduleDialog({ mode = "create", schedule = null } = {}) {
  if (!selectionState.selectedEventId) {
    revealEventSelectionCue();
    return;
  }
  const editing = mode === "edit" && schedule;
  const current = selectedSchedule.value;
  const lastPickedDate = normalizeDateInputValue(scheduleDialogState.lastPickedDate);
  let form;
  if (editing) {
    form = {
      label: schedule.label || "",
      location: ensureString(schedule.location),
      date: normalizeDateInputValue(schedule.startAt || schedule.date) || lastPickedDate,
      start: extractTimePart(schedule.startAt),
      end: extractTimePart(schedule.endAt),
      recruitGl: schedule.recruitGl !== false
    };
  } else {
    const start = scheduleMemory.start || extractTimePart(current?.startAt);
    const end = scheduleMemory.end || extractTimePart(current?.endAt);
    form = {
      location: scheduleMemory.location || ensureString(current?.location),
      date: lastPickedDate || normalizeDateInputValue(current?.date || current?.startAt || current?.endAt) || formatDateKey(new Date()),
      start,
      end: end || start
    };
  }
  prepareScheduleDialog({
    mode: editing ? "edit" : "create",
    scheduleId: editing ? schedule.id : "",
    form,
    locations: collectLocationOptions(scheduleMemory.locations, eventSchedules.value, form.location)
  });
  openDialog(SCHEDULE_DIALOG_ID);
}

export function closeScheduleDialog() {
  closeDialog(SCHEDULE_DIALOG_ID);
}

export function editSelectedSchedule() {
  if (selectedSchedule.value) openScheduleDialog({ mode: "edit", schedule: selectedSchedule.value });
}

/** 日程のダイアログの「追加」「保存」。失敗したらダイアログにエラーを出す */
export async function submitScheduleDialog() {
  const state = scheduleDialogState;
  if (state.submitting) return;
  state.submitting = true;
  state.error = "";
  try {
    const { mode, scheduleId, form } = state;
    const values = resolveScheduleFormValues({ ...form, recruitGl: form.recruitGl !== false });
    const eventId = selectionState.selectedEventId;
    const editing = mode === "edit";
    schedulesLoading.begin(editing ? "日程を更新しています…" : "日程を保存しています…");
    try {
      const savedId = editing
        ? (await updateSchedule(eventId, scheduleId, values), scheduleId)
        : await createSchedule(eventId, values, eventSchedules.value.map((schedule) => schedule.id));
      await loadEvents();
      selectSchedule(savedId);
    } finally {
      schedulesLoading.end();
    }
    rememberScheduleLocation(values.location);
    rememberScheduleTimes(form.start, form.end);
    closeScheduleDialog();
  } catch (error) {
    console.error("日程を保存できませんでした", error);
    state.error = error?.message || "日程の保存に失敗しました。";
  } finally {
    state.submitting = false;
  }
}

/** 確認してから、日程と、その質問フォームのリンク・関連データを削除する */
async function deleteScheduleWithConfirm(schedule) {
  const label = schedule?.label || schedule?.id;
  const confirmed = await confirmDialog({
    title: "日程の削除",
    description: `日程「${label}」と、質問フォームのリンクを削除します。よろしいですか？`,
    confirmLabel: "削除する",
    cancelLabel: "キャンセル",
    tone: "danger"
  });
  if (!confirmed) return;
  schedulesLoading.begin(`日程「${label}」を削除しています…`);
  try {
    const { cleanedUp } = await deleteSchedule(selectionState.selectedEventId, schedule.id);
    if (!cleanedUp) {
      showFlowAlert(
        `日程「${label}」を削除しました。表示用のデータや GL の割り当てなど、関連データの一部は削除できませんでした。`,
        "warning"
      );
    }
    await loadEvents();
    selectSchedule("");
  } finally {
    schedulesLoading.end();
  }
}

export function deleteSelectedSchedule() {
  if (!selectedSchedule.value) return;
  deleteScheduleWithConfirm(selectedSchedule.value).catch((error) => {
    console.error("日程を削除できませんでした", error);
    showFlowAlert(error?.message || "日程の削除に失敗しました。");
  });
}

/** 一覧で2件以上選んでいる日程を、まとめて確認してから1件ずつ削除する */
export async function deleteSelectedSchedules() {
  const schedules = selectionIds(selectionState.selectedScheduleId, selectionState.scheduleBatch)
    .map((id) => eventSchedules.value.find((schedule) => schedule.id === id))
    .filter(Boolean);
  if (schedules.length < 2) return;
  const confirmed = await confirmDialog({
    title: "選択した日程を削除",
    description: `${schedules.length}件の日程を削除します。よろしいですか？`,
    confirmLabel: "削除する",
    cancelLabel: "キャンセル"
  });
  if (!confirmed) return;
  selectionState.scheduleBatch = new Set();
  const eventId = selectionState.selectedEventId;
  const failures = [];
  const partial = [];
  schedulesLoading.begin(`${schedules.length}件の日程を削除しています…`);
  for (const schedule of schedules) {
    try {
      const { cleanedUp } = await deleteSchedule(eventId, schedule.id);
      if (!cleanedUp) partial.push(schedule.label || schedule.id);
    } catch (error) {
      console.error("日程を削除できませんでした", { scheduleId: schedule.id, error });
      failures.push(schedule.label || schedule.id);
    }
  }
  try {
    await loadEvents();
    selectSchedule("");
  } catch (error) {
    console.error("日程を読み直せませんでした", error);
  } finally {
    schedulesLoading.end();
  }
  if (failures.length) {
    showFlowAlert(`次の日程は削除できませんでした: ${failures.join("、")}`, "warning");
  } else if (partial.length) {
    showFlowAlert(
      `日程を削除しました。次の日程は、表示用のデータや GL の割り当てなど、関連データの一部を削除できませんでした: ${partial.join("、")}`,
      "warning"
    );
  }
}

// --- ログイン ---

let redirecting = false;

/** ログイン画面へ戻す（一度だけ） */
function goBackToLogin() {
  if (redirecting) return;
  redirecting = true;
  appendAuthDebugLog("events:redirect:login");
  eventsLoading.reset();
  schedulesLoading.reset();
  resetSelection();
  resetConflict();
  goToLogin();
}

/** ログインしている：管理者かを確かめ、イベントを読み込む。管理者でなければ知らせてログアウトする */
async function handleSignedIn(user) {
  clearFlowAlert();
  promptFullscreenOnLogin();
  eventsLoading.begin("権限を確認しています…");
  try {
    await ensureEventsAdmin(eventsApi, user);
    markSessionReady();
    eventsLoading.updateMessage("イベント情報を読み込んでいます…");
    await loadEvents();
    preloadOperatorEmbed();
  } catch (error) {
    console.error("events の画面を始められませんでした", error);
    if (isPermissionError(error)) {
      showFlowAlert((error instanceof Error && error.message) || "アクセス権限がありません。管理者に確認してください。");
      await signOutQuietly();
      return;
    }
    showFlowAlert((error instanceof Error && error.message) || "イベント情報の読み込みに失敗しました。時間をおいて再度お試しください。");
    // 権限の確認が一時的に失敗しただけなら、以前のログインで管理者になっていれば読める
    markSessionReady();
  } finally {
    eventsLoading.reset();
    schedulesLoading.reset();
  }
}

/** ログインしていない。このページでログインしていた（ログアウトした）なら、ログイン画面へ戻す */
function handleSignedOut({ wasSignedIn }) {
  selectionState.events = [];
  eventsPanelState.ready = true;
  clearFlowAlert();
  if (wasSignedIn) {
    appendAuthDebugLog("events:handle-auth-state:signed-out");
    goBackToLogin();
  }
}

/**
 * ログインの見張りと、タブの題を始めます（EventsApp.vue が1回だけ呼ぶ）。止める関数を返す。
 * ログイン画面から引き継いでログインし、しばらく待ってもログインしていなければログイン画面へ戻す（events-auth.js）
 */
export function initEventsFlow() {
  replayAuthDebugLog({ label: "[auth-debug] existing log (events)", clear: false });
  const scope = effectScope(true);
  scope.run(() => {
    watch(
      () => selectionState.events.length,
      (count) => {
        document.title = count > 0 ? `イベントコントロールセンター (${count}件)` : "イベントコントロールセンター";
      },
      { immediate: true }
    );
    const stopAuth = startEventsAuthSession({
      onSignedIn: handleSignedIn,
      onSignedOut: handleSignedOut,
      onGiveUp: goBackToLogin,
      onError: (error) => {
        console.error("ログインの状態を扱えませんでした", error);
        showFlowAlert(error?.message || "初期化に失敗しました。時間をおいて再度お試しください。");
      }
    });
    onScopeDispose(() => {
      stopAuth();
      clearTimeout(pendingTimer);
    });
  });
  return () => scope.stop();
}
