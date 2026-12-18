// schedule-conflict.js: 日程の競合判定（イベント管理画面・オペレーター画面で共有）。
//
// 唯一の正解は「ディスプレイの割り当て」= render/events/{eventId}/activeSchedule（GAS の
// lockDisplaySchedule_ だけが書く）。presence（誰がどの日程を見ているか）は表示用の情報で、
// 判定には使わない。詳しくは docs/schedule-conflict.md を参照。
//
// このファイルは Firebase に依存しない純粋な関数だけを置く（node --test でテストできるようにするため）。
import { normalizeEventId, normalizeScheduleId } from "./channel-paths.js";

/**
 * 競合判定の結果。
 * - "inactive":   判定の対象外（イベント・日程が未確定、またはテロップ操作なしモード）
 * - "unassigned": ディスプレイに割り当てが無い（ディスプレイ未接続、または誰も設定していない）
 * - "aligned":    自分の日程とディスプレイの割り当てが一致している
 * - "mismatch":   ディスプレイが別の日程を表示している（利用者の判断が必要）
 * @typedef {"inactive" | "unassigned" | "aligned" | "mismatch"} ScheduleConflictStatus
 */

/**
 * @typedef {Object} ActiveSchedule
 * @property {string} eventId
 * @property {string} scheduleId
 * @property {string} scheduleKey
 * @property {string} lockedByUid
 * @property {string} lockedByName
 * @property {number} lockedAt
 */

const ensureString = (value) => String(value ?? "").trim();

/**
 * イベントIDと日程IDから日程キー（`${eventId}::${scheduleId}`）を作ります。
 * GAS の buildScheduleKey_ と同じ規則です。
 * @param {unknown} eventId
 * @param {unknown} scheduleId
 * @returns {string}
 */
export function buildScheduleKey(eventId, scheduleId) {
  const eventKey = normalizeEventId(eventId);
  if (!eventKey) {
    return "";
  }
  return `${eventKey}::${normalizeScheduleId(scheduleId)}`;
}

/**
 * activeSchedule / assignment の生データを、境界で一度だけ解釈します。
 * 形が不正な場合は null を返します。
 * @param {unknown} raw
 * @returns {ActiveSchedule | null}
 */
export function parseActiveSchedule(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const eventId = normalizeEventId(raw.eventId);
  const rawScheduleId = ensureString(raw.scheduleId);
  if (!eventId || !rawScheduleId) {
    return null;
  }
  const scheduleId = normalizeScheduleId(rawScheduleId);
  return {
    eventId,
    scheduleId,
    scheduleKey: buildScheduleKey(eventId, scheduleId),
    lockedByUid: ensureString(raw.lockedByUid),
    lockedByName: ensureString(raw.lockedByName) || ensureString(raw.lockedByEmail),
    lockedAt: Number(raw.lockedAt || raw.updatedAt || 0) || 0
  };
}

/**
 * 自分の日程とディスプレイの割り当てを比べて、競合の状態を判定します。
 * @param {Object} input
 * @param {string} input.eventId - 選択中のイベントID
 * @param {string} input.scheduleId - 自分がテロップ操作に使う（確定した）日程ID。未確定なら ""
 * @param {boolean} input.telopEnabled - テロップ操作モードなら true（テロップ操作なしモードなら false）
 * @param {ActiveSchedule | null} input.assignment - parseActiveSchedule 済みの割り当て
 * @returns {{ status: ScheduleConflictStatus, selfKey: string, assignment: ActiveSchedule | null }}
 */
export function evaluateScheduleConflict({ eventId, scheduleId, telopEnabled, assignment }) {
  const normalizedEventId = normalizeEventId(eventId);
  const rawScheduleId = ensureString(scheduleId);
  const selfKey = normalizedEventId && rawScheduleId ? buildScheduleKey(normalizedEventId, rawScheduleId) : "";
  // 別イベントの割り当ては、このイベントにとっては「割り当て無し」と同じ
  const relevantAssignment =
    assignment && assignment.eventId === normalizedEventId ? assignment : null;

  if (!telopEnabled || !selfKey) {
    return { status: "inactive", selfKey, assignment: relevantAssignment };
  }
  if (!relevantAssignment) {
    return { status: "unassigned", selfKey, assignment: null };
  }
  if (relevantAssignment.scheduleKey === selfKey) {
    return { status: "aligned", selfKey, assignment: relevantAssignment };
  }
  return { status: "mismatch", selfKey, assignment: relevantAssignment };
}

/**
 * GAS の lockDisplaySchedule の応答を解釈します。
 * @param {unknown} response
 * @returns {{ ok: true, assignment: ActiveSchedule | null } | { ok: false, conflict: true, assignment: ActiveSchedule | null }}
 */
export function parseLockResponse(response) {
  const assignment = parseActiveSchedule(response && typeof response === "object" ? response.assignment : null);
  if (response && typeof response === "object" && response.conflict === true) {
    return { ok: false, conflict: true, assignment };
  }
  return { ok: true, assignment };
}

/**
 * 旧バージョンの GAS が返す「他人が固定している」エラーかどうかを判定します。
 * GAS の反映前でも、新しい画面が競合として扱えるようにするためのものです。
 * @param {unknown} error
 * @returns {boolean}
 */
export function isLegacyLockedByOtherError(error) {
  const message = ensureString(error && typeof error === "object" ? error.message : error);
  return message.includes("他のオペレーターがディスプレイを固定しています");
}

/**
 * ディスプレイ未接続などで割り当てを設定できないエラーかどうかを判定します。
 * @param {unknown} error
 * @returns {boolean}
 */
export function isDisplayUnavailableError(error) {
  const message = ensureString(error && typeof error === "object" ? error.message : error);
  return message.includes("ディスプレイのセッションが有効ではありません") ||
    message.includes("ディスプレイのセッション情報が不完全です");
}
