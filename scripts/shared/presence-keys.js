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
