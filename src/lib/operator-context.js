// operator-context.js: 埋め込みのテロップ操作（window.operatorEmbed.setContext）に渡す文脈を、選んでいるものから作ります。
// Vue にも DOM にも Firebase にも依存しない。
import { ensureString } from "../../scripts/shared/text.js";
import { derivePresenceScheduleKey } from "../../scripts/shared/presence-keys.js";

/**
 * @param {{
 *   event: { id: string, name?: string } | null,
 *   schedules: Array<{ id: string, label?: string, location?: string, startAt?: string, endAt?: string }>,
 *   selectedScheduleId: string,
 *   committedScheduleId: string,
 *   committedScheduleLabel: string,
 *   scheduleCommitted: boolean,
 *   sessionId: string,
 *   ownerUid: string
 * }} input 日程は、選んでいる日程（無ければ確定した日程）。selectionConfirmed は、確定した日程があるとき
 */
export function buildOperatorContext({
  event,
  schedules,
  selectedScheduleId,
  committedScheduleId,
  committedScheduleLabel,
  scheduleCommitted,
  sessionId,
  ownerUid
}) {
  const find = (id) => (id ? (schedules || []).find((schedule) => ensureString(schedule?.id) === id) || null : null);
  const eventId = ensureString(event?.id);
  const committedId = ensureString(committedScheduleId);
  const selected = find(ensureString(selectedScheduleId));
  const committed = find(committedId);
  const schedule = selected || committed;
  const scheduleId = ensureString(schedule?.id) || ensureString(selectedScheduleId) || committedId;
  const committedLabel = committedId ? ensureString(committedScheduleLabel) || ensureString(committed?.label) || committedId : "";
  const scheduleLabel = ensureString(schedule?.label) || committedLabel || scheduleId;
  const context = {
    eventId,
    eventName: ensureString(event?.name) || eventId,
    scheduleId,
    scheduleLabel,
    startAt: ensureString(schedule?.startAt) || ensureString(committed?.startAt),
    endAt: ensureString(schedule?.endAt) || ensureString(committed?.endAt),
    location: ensureString(schedule?.location) || ensureString(committed?.location),
    committedScheduleId: committedId,
    committedScheduleLabel: committedLabel,
    committedScheduleKey: committedId
      ? derivePresenceScheduleKey(eventId, { scheduleId: committedId, scheduleLabel: committedLabel }, sessionId)
      : "",
    scheduleKey: scheduleId || scheduleLabel ? derivePresenceScheduleKey(eventId, { scheduleId, scheduleLabel }, sessionId) : "",
    selectionConfirmed: Boolean(committedId) || Boolean(eventId && scheduleId && scheduleCommitted)
  };
  if (ensureString(ownerUid)) context.ownerUid = ensureString(ownerUid);
  return context;
}

/** 文脈が変わったかを比べるための文字列 */
export function operatorContextSignature(context) {
  return [
    "eventId",
    "scheduleId",
    "scheduleKey",
    "eventName",
    "scheduleLabel",
    "location",
    "startAt",
    "endAt",
    "committedScheduleId",
    "committedScheduleLabel",
    "committedScheduleKey",
    "ownerUid"
  ]
    .map((key) => ensureString(context?.[key]))
    .join("::");
}
