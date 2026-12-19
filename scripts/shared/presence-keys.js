// presence-keys.js: オペレーターの在席（operatorPresence）の日程のキーの決め方と、在席の読み方です（events とオペレーターで共通）。
import { normalizeScheduleId, buildScheduleKey } from "./channel-paths.js";
import { ensureString } from "./text.js";

/**
 * Derive a stable presence schedule key used for operator/display coordination.
 * @param {string} eventId
 * @param {{ scheduleKey?: string, scheduleId?: string, scheduleLabel?: string }} payload
 * @param {string} entryId
 * @returns {string}
 */
export function derivePresenceScheduleKey(eventId, payload = {}, entryId = "") {
  const normalizedEvent = ensureString(eventId);
  const normalizedEntry = ensureString(entryId);
  const source = payload && typeof payload === "object" ? payload : {};

  const rawKey = ensureString(source.scheduleKey);
  if (rawKey) {
    return rawKey;
  }

  const scheduleId = ensureString(source.scheduleId);
  if (normalizedEvent && scheduleId) {
    return buildScheduleKey(normalizedEvent, scheduleId);
  }
  if (scheduleId) {
    return normalizeScheduleId(scheduleId);
  }

  const scheduleLabel = ensureString(source.scheduleLabel);
  if (scheduleLabel) {
    const sanitized = scheduleLabel.replace(/\s+/g, " ").trim().replace(/::/g, "／");
    if (normalizedEvent) {
      return `${normalizedEvent}::label::${sanitized}`;
    }
    return `label::${sanitized}`;
  }

  if (normalizedEvent && normalizedEntry) {
    return `${normalizedEvent}::session::${normalizedEntry}`;
  }

  return normalizedEntry || normalizedEvent || "";
}

/**
 * 在席（operatorPresence/{eventId}/{entryId}）を、読む側で使う形にします。
 * 書くのは events の画面の syncHostPresence だけ（scripts/events/managers/firebase-manager.js）。
 * 日程は、確定した日程（scheduleId）が無ければ、選んでいる日程（selectedScheduleId）にする。
 * @param {string} eventId 読んでいるイベント
 * @param {string} entryId 在席のキー（sessionId）
 * @param {Record<string, unknown>} payload
 */
export function readPresenceEntry(eventId, entryId, payload = {}) {
  const value = payload && typeof payload === "object" ? payload : {};
  const id = ensureString(entryId);
  const uid = ensureString(value.uid);
  const scheduleId = ensureString(value.scheduleId) || ensureString(value.selectedScheduleId);
  const scheduleLabel = ensureString(value.scheduleLabel) || ensureString(value.selectedScheduleLabel);
  return {
    entryId: id,
    sessionId: ensureString(value.sessionId) || id,
    uid,
    displayName: ensureString(value.displayName) || ensureString(value.email) || uid || id,
    eventId: ensureString(value.eventId),
    scheduleId,
    scheduleLabel,
    scheduleKey: derivePresenceScheduleKey(eventId, { scheduleKey: value.scheduleKey, scheduleId, scheduleLabel }, id),
    selectedScheduleId: ensureString(value.selectedScheduleId),
    selectedScheduleLabel: ensureString(value.selectedScheduleLabel),
    updatedAt: Number(value.clientTimestamp || value.updatedAt || 0) || 0,
    source: ensureString(value.source)
  };
}

