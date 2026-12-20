// display-lock.js: ディスプレイを日程に固定します（GAS の lockDisplaySchedule）。
// - 利用者が「固定」を押したとき（lockDisplayToCurrentSchedule）
// - ディスプレイに割り当てが無いとき、確定した日程を自動で設定する（evaluateScheduleConflict）
// - 自分の日程に固定済みのあとでつないだディスプレイを、同じ日程のまま承認する（evaluateScheduleConflict）
// 日程の競合の判断とダイアログは、events の画面（src/events/schedule-conflict.js）が受け持つ（docs/schedule-conflict.md）。
import { operatorState, operatorSession } from "./operator-state.js";
import { showToast } from "./toast-state.js";
import { isDisplayOnline } from "./display-monitor.js";
import { updateScheduleContext } from "./telop-context.js";
import { gasApi } from "../services/gas-api.js";
import {
  resolveActiveChannel,
  resolveCurrentScheduleKey,
  resolveDisplayAssignment,
  resolveScheduleLabel,
  describeChannelAssignment
} from "../lib/operator-channel.js";
import { isDisplayAssetMissing, hasUnapprovedLiveSession } from "../lib/display-status.js";
import { normalizeScheduleId, buildScheduleKey, extractScheduleKeyParts } from "../lib/channel-paths.js";
import { parseActiveSchedule, parseLockResponse } from "../lib/schedule-conflict.js";
import { GAS_ACTIONS } from "../lib/gas-actions.js";
import { auth } from "../services/firebase/client.js";
import { error as logDisplayLinkError } from "../lib/display-link-logger.js";

// ディスプレイ未割り当て時の自動設定を、同じ日程で再試行するまでの間隔
const AUTO_LOCK_RETRY_MS = 15_000;
/** あとからつないだディスプレイを承認し直した時刻 */
let lateApprovalAttemptAt = 0;

const view = () => ({ state: operatorState, pageContext: operatorSession.pageContext });
/** 選んでいるイベントの割り当て（無ければ GAS が書いたもの） */
const knownAssignment = () => operatorState.channelAssignment || resolveDisplayAssignment(view());

/**
 * ディスプレイの割り当てを、届くのを待たずに状態に入れます（固定したとき・固定が先を越されたとき）。
 * @param {object | null} assignment
 */
export function applyAssignmentLocally(assignment) {
  if (!assignment || typeof assignment !== "object") return;
  const fallbackLabel = String(assignment.scheduleLabel || "").trim();
  const rawScheduleKey = String(assignment.scheduleKey || "").trim();
  const parsedKey = extractScheduleKeyParts(rawScheduleKey);
  const eventId = String(assignment.eventId || "").trim() || parsedKey.eventId || "";
  const scheduleId = String(assignment.scheduleId || "").trim() || parsedKey.scheduleId || "";
  // 選んでいるイベントと違えば入れない
  const activeEventId = operatorState.activeEventId || "";
  if (activeEventId && eventId && eventId !== activeEventId) {
    operatorState.channelAssignment = null;
    return;
  }
  const normalizedScheduleId = scheduleId ? normalizeScheduleId(scheduleId) : "";
  const canonicalScheduleKey = eventId && normalizedScheduleId ? buildScheduleKey(eventId, normalizedScheduleId) : "";
  const scheduleKey = rawScheduleKey || canonicalScheduleKey || normalizedScheduleId;
  const scheduleLabel = scheduleKey
    ? resolveScheduleLabel(view(), scheduleKey, fallbackLabel, normalizedScheduleId) || fallbackLabel || normalizedScheduleId
    : fallbackLabel || normalizedScheduleId;
  const enriched = {
    ...assignment,
    eventId,
    scheduleId,
    scheduleLabel,
    scheduleKey,
    canonicalScheduleKey,
    canonicalScheduleId: normalizedScheduleId
  };
  operatorState.displaySession = {
    ...(operatorState.displaySession || {}),
    assignment: enriched,
    eventId,
    scheduleId,
    scheduleLabel,
    scheduleKey,
    canonicalScheduleKey,
    canonicalScheduleId: normalizedScheduleId
  };
  operatorState.channelAssignment = activeEventId && eventId === activeEventId ? enriched : null;
  operatorState.autoLockAttemptKey = "";
  operatorState.autoLockAttemptAt = 0;
}

/**
 * ディスプレイをその日程に固定します。
 * @param {{ silent?: boolean, autoLock?: boolean, takeover?: boolean }} options
 *   takeover: 利用者が明示的に「固定」を押した場合のみ true。画面に表示中の割り当てを前提に引き継ぐ。
 *   それ以外（自動）は「割り当て無し」を前提に送るため、他人の割り当ては上書きしない。
 * @returns {Promise<object | null | undefined>} 固定した割り当て
 */
export async function lockDisplayToSchedule(eventId, scheduleId, scheduleLabel, options = {}) {
  const normalizedEvent = String(eventId || "").trim();
  const normalizedSchedule = String(scheduleId || "").trim();
  const label = String(scheduleLabel || "").trim();
  const silent = options?.silent === true;
  const notify = (message, type) => {
    if (!silent) showToast(message, type);
  };
  if (isDisplayAssetMissing(operatorState.displayAsset)) {
    notify("ディスプレイのページ（display.html）が配置されていないため固定できません。", "error");
    return;
  }
  if (!normalizedEvent) {
    notify("イベントが選択されていないため固定できません。", "error");
    return;
  }
  if (!normalizedSchedule) {
    notify("日程が選択されていないため固定できません。", "error");
    return;
  }
  if (operatorState.isChannelLocking) return;
  operatorState.isChannelLocking = true;
  const identity = operatorSession.operatorIdentity || {};
  try {
    const known = parseActiveSchedule(knownAssignment());
    const expectedScheduleKey = options?.takeover === true && known && known.eventId === normalizedEvent ? known.scheduleKey : "";
    const response = await gasApi.apiPost({
      action: GAS_ACTIONS.LOCK_DISPLAY_SCHEDULE,
      eventId: normalizedEvent,
      scheduleId: normalizedSchedule,
      scheduleLabel: label,
      operatorName: String(identity.displayName || "").trim(),
      expectedScheduleKey
    });
    if (parseLockResponse(response).ok === false) {
      // 先に別の割り当てがあった。上書きせず、最新の割り当てに従う（判断はイベント管理画面のダイアログで行う）
      if (response?.assignment) applyAssignmentLocally(response.assignment);
      notify("直前に別のオペレーターがディスプレイの日程を設定しました。最新の状態を確認してください。", "error");
      return null;
    }
    const normalizedScheduleId = normalizeScheduleId(normalizedSchedule);
    const fallbackLabel =
      label || (normalizedScheduleId === "__default_schedule__" ? "未選択" : normalizedSchedule || normalizedScheduleId || normalizedEvent);
    const canonicalScheduleKey = buildScheduleKey(normalizedEvent, normalizedScheduleId);
    const applied = response?.assignment || {
      eventId: normalizedEvent,
      scheduleId: normalizedScheduleId,
      scheduleLabel: fallbackLabel,
      scheduleKey: canonicalScheduleKey,
      canonicalScheduleKey,
      canonicalScheduleId: normalizedScheduleId,
      lockedAt: Date.now(),
      lockedByUid: String(identity.uid || auth.currentUser?.uid || "").trim(),
      lockedByEmail: String(identity.email || "").trim(),
      lockedByName: String(identity.displayName || "").trim() || String(identity.email || "").trim()
    };
    applyAssignmentLocally(applied);
    const committedEventId = String(applied?.eventId || normalizedEvent).trim();
    const committedScheduleId = normalizeScheduleId(applied?.scheduleId || normalizedScheduleId);
    const committedLabel = String(applied?.scheduleLabel || "").trim() || fallbackLabel || committedScheduleId;
    const committedKey = committedEventId && committedScheduleId ? buildScheduleKey(committedEventId, committedScheduleId) : "";
    operatorState.committedScheduleId = committedScheduleId;
    operatorState.committedScheduleLabel = committedLabel;
    operatorState.committedScheduleKey = committedKey;
    operatorSession.pageContext = {
      ...operatorSession.pageContext,
      eventId: committedEventId,
      scheduleId: committedScheduleId,
      scheduleKey: committedKey,
      scheduleLabel: committedLabel,
      selectionConfirmed: true
    };
    updateScheduleContext({ selectionConfirmed: true });
    const summary = describeChannelAssignment(view());
    notify(summary ? `${summary}に固定しました。` : "ディスプレイのチャンネルを固定しました。", "success");
    operatorState.autoLockAttemptKey = "";
    operatorState.autoLockAttemptAt = 0;
    return applied;
  } catch (error) {
    logDisplayLinkError("Failed to lock display schedule", {
      eventId: normalizedEvent || null,
      scheduleId: normalizeScheduleId(normalizedSchedule) || null,
      error
    });
    notify(error?.message || "日程の固定に失敗しました。", "error");
  } finally {
    operatorState.isChannelLocking = false;
    evaluateScheduleConflict();
  }
}

/** 「この日程に固定」（バナー）：扱っている日程に固定する */
export function lockDisplayToCurrentSchedule(options = {}) {
  const { eventId, scheduleId } = resolveActiveChannel(view());
  if (!String(eventId || "").trim()) {
    showToast("イベントが選択されていません。", "error");
    return;
  }
  const label = resolveScheduleLabel(view(), resolveCurrentScheduleKey(view()), operatorState.activeScheduleLabel, scheduleId);
  return lockDisplayToSchedule(eventId, scheduleId, label, options);
}

/**
 * 確定した日程と、ディスプレイの日程の割り当てが違えば、ディスプレイをその日程に固定します（つながっているときだけ）。
 * 失敗しても画面の更新は止めない。
 */
export function autoLockDisplaySchedule(eventId, scheduleId, scheduleLabel) {
  const assignment = knownAssignment();
  const matches =
    assignment &&
    String(assignment.eventId || "").trim() === eventId &&
    String(assignment.scheduleId || "").trim() === normalizeScheduleId(scheduleId);
  if (matches || !isDisplayOnline()) return;
  lockDisplayToSchedule(eventId, scheduleId, scheduleLabel || scheduleId, { silent: true }).catch((error) => {
    console.warn("[DisplaySchedule] Failed to auto-lock display schedule:", error);
  });
}

/**
 * ディスプレイに割り当てが無いとき、自分の確定した日程を設定します。
 * GAS には「割り当て無し」を前提として送るので、先に誰かが設定していたら上書きしない。
 * 割り当てが自分の日程と同じで、まだ承認されていないディスプレイがあれば、同じ日程でもう一度固定して承認する
 * （GAS は固定したときにつながっていたディスプレイだけを承認するため。あとから開いた display2.html などが表示を書けなかった）。
 * このときは割り当てを前提として送るので、直前に日程が変わっていたら上書きしない。
 */
export function evaluateScheduleConflict() {
  if (operatorState.selectionConfirmed !== true) return;
  const eventId = operatorState.activeEventId || "";
  if (!eventId || operatorState.isChannelLocking) return;
  if (!isDisplayOnline()) return;
  const scheduleKey = resolveCurrentScheduleKey(view());
  const { scheduleId } = extractScheduleKeyParts(scheduleKey);
  if (!scheduleId) return;
  const assignment = parseActiveSchedule(knownAssignment());
  const now = Date.now();
  if (assignment && assignment.eventId === eventId) {
    const selfKey = buildScheduleKey(eventId, normalizeScheduleId(scheduleId));
    if (assignment.scheduleKey !== selfKey || !hasUnapprovedLiveSession(operatorState.displaySessions, selfKey, now)) return;
    // 固定に成功すると autoLockAttempt* は消えるので、承認し直しは別に間隔を空ける（セッションに割り当てが届くまで繰り返さない）
    if (now - lateApprovalAttemptAt < AUTO_LOCK_RETRY_MS) return;
    lateApprovalAttemptAt = now;
    const label = resolveScheduleLabel(view(), scheduleKey, operatorState.activeScheduleLabel, scheduleId);
    void lockDisplayToSchedule(eventId, scheduleId, label, { silent: true, autoLock: true, takeover: true });
    return;
  }
  const attemptAt = Number(operatorState.autoLockAttemptAt || 0);
  if (String(operatorState.autoLockAttemptKey || "") === scheduleKey && attemptAt && now - attemptAt < AUTO_LOCK_RETRY_MS) return;
  operatorState.autoLockAttemptKey = scheduleKey;
  operatorState.autoLockAttemptAt = now;
  const label = resolveScheduleLabel(view(), scheduleKey, operatorState.activeScheduleLabel, scheduleId);
  void lockDisplayToSchedule(eventId, scheduleId, label, { silent: true, autoLock: true });
}
