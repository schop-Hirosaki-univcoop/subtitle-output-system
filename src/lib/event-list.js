// event-list.js: データベースのイベントと日程を、画面で使うイベントの一覧（日程つき）にします。
import { ensureString } from "../../scripts/shared/text.js";
import { toMillis } from "../../scripts/shared/admin-utils.js";

/**
 * @param {Record<string, { name?: string, createdAt?: number, updatedAt?: number }> | null} eventsValue questionIntake/events
 * @param {Record<string, Record<string, object>> | null} schedulesTree questionIntake/schedules
 * @returns {Array<{ id: string, name: string, schedules: object[], scheduleCount: number, createdAt: number, updatedAt: number }>}
 *   イベントは作った順（同じなら名前順）、日程は始まる順（同じなら ID 順）
 */
export function buildEventList(eventsValue, schedulesTree) {
  const events = Object.entries(eventsValue && typeof eventsValue === "object" ? eventsValue : {}).map(([eventId, eventValue]) => {
    const branch = schedulesTree?.[eventId] && typeof schedulesTree[eventId] === "object" ? schedulesTree[eventId] : {};
    const schedules = Object.entries(branch).map(([scheduleId, value]) => ({
      id: ensureString(scheduleId),
      label: ensureString(value?.label),
      location: ensureString(value?.location),
      date: ensureString(value?.date || ""),
      startAt: ensureString(value?.startAt || value?.date),
      endAt: ensureString(value?.endAt || ""),
      recruitGl: value?.recruitGl !== false,
      createdAt: value?.createdAt || 0
    }));
    schedules.sort((a, b) => {
      const startDiff = toMillis(a.startAt || a.createdAt) - toMillis(b.startAt || b.createdAt);
      return startDiff !== 0 ? startDiff : a.id.localeCompare(b.id, "ja", { numeric: true });
    });
    return {
      id: ensureString(eventId),
      name: ensureString(eventValue?.name) || ensureString(eventId),
      schedules,
      scheduleCount: schedules.length,
      createdAt: eventValue?.createdAt || 0,
      updatedAt: eventValue?.updatedAt || 0
    };
  });
  events.sort((a, b) => {
    const createdDiff = toMillis(a.createdAt) - toMillis(b.createdAt);
    return createdDiff !== 0 ? createdDiff : a.name.localeCompare(b.name, "ja", { numeric: true });
  });
  return events;
}
