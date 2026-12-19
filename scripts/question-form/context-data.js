// context-data.js: 質問フォームのリンクから読んだ情報（イベント・日程）を、フォームで使う形にそろえます（Firebase を使わない）。
import { ensureTrimmedString } from "./value-utils.js";

/**
 * リンクから読んだ情報を、空白を除いた文字列だけの形にします。オブジェクトでなければ null。
 * @param {unknown} rawContext
 * @returns {null | { eventId: string, eventName: string, scheduleId: string, scheduleLabel: string, scheduleDate: string,
 *   scheduleLocation: string, scheduleStart: string, scheduleEnd: string, guidance: string }}
 */
export function normalizeContextData(rawContext) {
  if (!rawContext || typeof rawContext !== "object") {
    return null;
  }
  return {
    eventId: ensureTrimmedString(rawContext.eventId),
    eventName: ensureTrimmedString(rawContext.eventName),
    scheduleId: ensureTrimmedString(rawContext.scheduleId),
    scheduleLabel: ensureTrimmedString(rawContext.scheduleLabel),
    scheduleDate: ensureTrimmedString(rawContext.scheduleDate),
    scheduleLocation: ensureTrimmedString(rawContext.scheduleLocation),
    scheduleStart: ensureTrimmedString(rawContext.scheduleStart),
    scheduleEnd: ensureTrimmedString(rawContext.scheduleEnd),
    guidance: ensureTrimmedString(rawContext.guidance)
  };
}
