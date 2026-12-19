// schedule-conflict.js: events の画面での日程の競合の処理です（docs/schedule-conflict.md）。
// - 正解はディスプレイの割り当て render/events/{eventId}/activeSchedule（GAS だけが書く）。
// - 日程を確定してテロップ操作へ進むとき、GAS に「この日程にして」と頼む（claimForNavigation）。
//   そのとき知っている今の割り当てを一緒に送り、GAS 側で一致したときだけ書き換える。
// - 割り当てが自分の日程と違う（mismatch）と、ダイアログで選んでもらう。
//   1) ディスプレイの日程に合わせる  2) ディスプレイを自分の日程に切り替える  3) この日程のテロップ操作をやめる
// - 在席（誰がどの日程を開いているか）はダイアログで見せるだけで、判定には使わない（黙って切り替えてよいかの判断だけに使う）。
// 割り当ての購読と判定のし直しは、選んでいるイベント・確定した日程・割り当て・在席・ダイアログを閉じたことを見張って行う。
import { effectScope, shallowRef, watch } from "vue";
import { ensureString } from "../../scripts/shared/text.js";
import { evaluateScheduleConflict } from "../../scripts/shared/schedule-conflict.js";
import { formatScheduleRange } from "../../scripts/shared/schedule-range.js";
import { authState } from "./auth-state.js";
import { selectionState, eventSchedules } from "./selection-state.js";
import { operatorPresenceEntries } from "./presence-state.js";
import { dialogState, openDialog, closeDialog, isDialogOpen } from "./dialog-state.js";
import { scheduleConflictState, groupPresence, CHOICE_FOLLOW, CHOICE_RELEASE } from "./schedule-conflict-state.js";
import { buildConflictPresenceEntries } from "../lib/presence-entries.js";
import { watchDisplayAssignment, claimDisplaySchedule } from "../services/display-assignment.js";
import { showFlowAlert } from "./flow-alert.js";
import { showConsensusToast, hideConsensusToast } from "./consensus-toast-state.js";

export const CONFLICT_DIALOG_ID = "flow-schedule-conflict-dialog";
const CLAIM_FAILED_MESSAGE = "ディスプレイの日程を設定できませんでした。テロップ操作画面の表示を確認してください。";

/** 今のディスプレイの割り当て（選んでいるイベントのもの） */
const assignment = shallowRef(null);

let host = null;
let status = "inactive";
// 同じ割り当てに対してダイアログを何度も出さないためのキー（`${assignmentKey}|${selfKey}`）
let promptedKey = "";
// 今ダイアログに描いている状況のキー（同じ状況なら選択肢を初めに戻さない）
let renderedKey = "";
// GAS に割り当てを頼んでいる間（その間はダイアログを自動で出さない）
let claiming = false;
// 進む途中で競合したとき、ダイアログで解決したあとに続ける遷移
let pendingNavigation = null;

const evaluate = () =>
  evaluateScheduleConflict({
    eventId: selectionState.selectedEventId,
    scheduleId: selectionState.committedScheduleId,
    assignment: assignment.value
  });
const keyOf = (result) => `${result.assignment?.scheduleKey || ""}|${result.selfKey}`;
const findSchedule = (scheduleId) => eventSchedules.value.find((schedule) => schedule?.id === ensureString(scheduleId)) || null;

function describeSchedule(scheduleId) {
  const schedule = findSchedule(scheduleId);
  const label = ensureString(schedule?.label) || ensureString(scheduleId) || "未選択";
  const range = schedule ? formatScheduleRange(schedule.startAt, schedule.endAt) : "";
  return range ? `${label}（${range}）` : label;
}

function presenceEntries() {
  return buildConflictPresenceEntries(
    operatorPresenceEntries.value,
    eventSchedules.value,
    selectionState.selectedEventId,
    authState.user?.uid
  );
}

function setError(message = "") {
  scheduleConflictState.error = ensureString(message);
}

function setSubmitting(value) {
  scheduleConflictState.submitting = Boolean(value);
}

/** 状況をダイアログに入れ、選択肢を初め（ディスプレイに合わせる）に戻す */
function renderDialog(result = evaluate()) {
  renderedKey = keyOf(result);
  const current = result.assignment;
  scheduleConflictState.displayText = current ? describeSchedule(current.scheduleId) : "（未設定）";
  scheduleConflictState.selfText = describeSchedule(selectionState.committedScheduleId);
  scheduleConflictState.lockedBy = ensureString(current?.lockedByName);
  scheduleConflictState.choice = CHOICE_FOLLOW;
  scheduleConflictState.presence = groupPresence(presenceEntries());
}

function openConflictDialog() {
  renderDialog(evaluate());
  setError("");
  if (!isDialogOpen(CONFLICT_DIALOG_ID)) {
    host?.openDialog(CONFLICT_DIALOG_ID);
  }
}

function closeConflictDialog() {
  setSubmitting(false);
  if (isDialogOpen(CONFLICT_DIALOG_ID)) {
    closeDialog(CONFLICT_DIALOG_ID);
  }
}

/** ダイアログを閉じ、保留していた遷移を続ける */
function finish() {
  const navigation = pendingNavigation;
  pendingNavigation = null;
  closeConflictDialog();
  refreshConflict();
  if (navigation?.target) {
    host?.showPanel(navigation.target);
  }
}

/**
 * 判定し直します。競合が新しく起きたらダイアログを開き、解消したら閉じる。
 */
export function refreshConflict() {
  const previous = status;
  const result = evaluate();
  status = result.status;
  const open = isDialogOpen(CONFLICT_DIALOG_ID);
  if (result.status !== "mismatch") {
    if (open && !scheduleConflictState.submitting) {
      // ダイアログを出している間に競合が解消した（ほかの人が合わせた等）。保留中の遷移があれば続ける
      if (pendingNavigation) finish();
      else closeConflictDialog();
    }
    if (result.status !== previous) promptedKey = "";
    return result;
  }
  const key = keyOf(result);
  if (open) {
    // 状況が変わったときだけ選択肢を初めに戻す（在席が変わるたびに戻すと、選びかけた選択肢が消える）
    if (key !== renderedKey) renderDialog(result);
    else scheduleConflictState.presence = groupPresence(presenceEntries());
  } else if (!claiming && key !== promptedKey) {
    // 編集中のフォームなどを閉じてしまわないよう、ほかのダイアログが閉じてから出す
    if (dialogState.activeId) return result;
    promptedKey = key;
    pendingNavigation = null;
    openConflictDialog();
  }
  return result;
}

/** ディスプレイの割り当てを scheduleId にするよう GAS に頼む */
async function claim(scheduleId) {
  const eventId = selectionState.selectedEventId;
  const id = ensureString(scheduleId);
  if (!eventId || !id || !host?.api) return "error";
  const current = assignment.value;
  const { result, assignment: latest } = await claimDisplaySchedule(host.api, {
    eventId,
    scheduleId: id,
    scheduleLabel: ensureString(findSchedule(id)?.label) || id,
    operatorName: ensureString(authState.user?.displayName) || ensureString(authState.user?.email),
    expectedScheduleKey: current && current.eventId === eventId ? current.scheduleKey : ""
  });
  if (result === "ok" && latest) assignment.value = latest;
  if (result === "conflict" && latest !== undefined) assignment.value = latest;
  return result;
}

async function claimWhileBlocked(scheduleId) {
  claiming = true;
  try {
    return await claim(scheduleId);
  } finally {
    claiming = false;
  }
}

/** 割り当てを、ほかのテロップ操作中の人に聞かずに切り替えてよいか（割り当て中の日程を、ほかの人が開いていなければ） */
function canTakeOverSilently(current) {
  if (!current) return true;
  return !presenceEntries().some((entry) => !entry.isSelf && ensureString(entry.scheduleId) === current.scheduleId);
}

/**
 * 日程を確定してテロップ操作へ進むときに呼びます。そのまま進んでよければ true。
 * 競合したらダイアログを開き、解決したあとで navigation を続ける（false を返す）。
 * GAS が使えなくても運用は止めない（知らせて進む）。
 * @param {{ target: string, originPanel: string }} navigation
 */
export async function claimForNavigation(navigation) {
  const scheduleId = selectionState.committedScheduleId;
  if (!scheduleId) return true;
  const current = evaluate();
  if (current.status === "aligned") return true;
  const prompt = (result) => {
    pendingNavigation = navigation || null;
    promptedKey = keyOf(result);
    openConflictDialog();
    return false;
  };
  if (current.status === "mismatch" && !canTakeOverSilently(current.assignment)) {
    // ほかの人が設定した日程をディスプレイが表示中。黙って奪わず、判断してもらう
    return prompt(current);
  }
  const result = await claimWhileBlocked(scheduleId);
  if (result === "ok" || result === "no-display") {
    refreshConflict();
    return true;
  }
  if (result === "error") {
    // 割り当てが無いままなら、オペレーター画面の自動設定が 15 秒ごとに試し直す
    showFlowAlert(CLAIM_FAILED_MESSAGE);
    return true;
  }
  // conflict：直前に誰かが割り当てを変えた。最新の割り当てで判断し直す
  const latest = evaluate();
  status = latest.status;
  if (latest.status === "mismatch") return prompt(latest);
  if (latest.status !== "unassigned") return true;
  // 割り当てが消えていた（ディスプレイの再接続など）。もう一度だけ試す
  const retry = await claimWhileBlocked(scheduleId);
  refreshConflict();
  if (retry === "error" || retry === "conflict") showFlowAlert(CLAIM_FAILED_MESSAGE);
  return true;
}

/** ディスプレイの日程に自分の日程を合わせる（GAS は呼ばない）。合わせられたら true */
function follow() {
  const current = assignment.value;
  // 割り当てが消えた（ディスプレイが切断された等）。競合ではなくなった
  if (!current) return true;
  const schedule = findSchedule(current.scheduleId);
  if (!schedule) {
    setError("ディスプレイの日程がこのイベントの日程一覧に見つかりません。日程一覧を再読み込みしてください。");
    return false;
  }
  host?.followSchedule(schedule);
  showConsensusToast({
    label: ensureString(schedule.label) || schedule.id,
    range: formatScheduleRange(schedule.startAt, schedule.endAt),
    byline: ensureString(current.lockedByName)
  });
  return true;
}

/** ダイアログの「決定する」（ScheduleConflictForm.vue から） */
export async function submitConflict() {
  if (scheduleConflictState.submitting) return;
  const choice = ensureString(scheduleConflictState.choice);
  if (!choice) {
    setError("対応を選んでください。");
    return;
  }
  setError("");
  setSubmitting(true);
  try {
    if (choice === CHOICE_FOLLOW) {
      if (follow()) finish();
      return;
    }
    if (choice === CHOICE_RELEASE) {
      host?.setCommittedSchedule("");
      finish();
      return;
    }
    // CHOICE_SWITCH
    const result = await claim(selectionState.committedScheduleId);
    if (result === "ok" || result === "no-display") {
      finish();
      return;
    }
    if (result === "conflict") {
      renderDialog(evaluate());
      setError("直前に別のオペレーターがディスプレイの日程を変更しました。最新の状態を確認して、もう一度選んでください。");
      return;
    }
    setError("ディスプレイの日程を切り替えられませんでした。通信環境を確認して、もう一度お試しください。");
  } catch (error) {
    console.error("日程の競合を解決できませんでした", error);
    setError("処理に失敗しました。もう一度お試しください。");
  } finally {
    setSubmitting(false);
  }
}

/** ログアウトなどで、競合の状態をはじめに戻す */
export function resetConflict() {
  status = "inactive";
  promptedKey = "";
  pendingNavigation = null;
  setError("");
  closeConflictDialog();
  hideConsensusToast();
}

/**
 * 見張りを始めます（EventAdminApp が1回だけ呼ぶ。今の動きを移し終えたら EventsApp.vue から）。
 * @param {{
 *   api: { apiPost: (payload: object) => Promise<any> },
 *   openDialog: (id: string) => void,
 *   showPanel: (panel: string) => void,
 *   setCommittedSchedule: (scheduleId: string) => void,
 *   followSchedule: (schedule: object) => void
 * }} options followSchedule：その日程を選んで確定し、テロップ操作の文脈を合わせる
 * @returns {() => void} 見張りをやめる
 */
export function initScheduleConflict(options) {
  host = options;
  const scope = effectScope(true);
  scope.run(() => {
    let stop = () => {};
    watch(
      () => selectionState.selectedEventId,
      (eventId) => {
        stop();
        stop = () => {};
        assignment.value = null;
        promptedKey = "";
        if (eventId) {
          stop = watchDisplayAssignment(eventId, (next) => {
            if (selectionState.selectedEventId === eventId) assignment.value = next;
          });
        }
      },
      { immediate: true }
    );
    watch([assignment, () => selectionState.committedScheduleId, () => selectionState.selectedEventId, operatorPresenceEntries], () =>
      refreshConflict()
    );
    // ほかのダイアログを閉じたら、保留していた競合のダイアログを出す。競合のダイアログを閉じたら、進む途中の行き先も捨てる
    watch(
      () => dialogState.activeId,
      (activeId, previousId) => {
        if (previousId === CONFLICT_DIALOG_ID && activeId !== CONFLICT_DIALOG_ID) {
          setError("");
          selectionState.pendingTarget = "";
        }
        if (!activeId && previousId !== CONFLICT_DIALOG_ID) queueMicrotask(refreshConflict);
      }
    );
    refreshConflict();
    return () => stop();
  });
  return () => {
    scope.stop();
    host = null;
  };
}
