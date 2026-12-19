// context-data.js: 質問フォームのリンクから読んだ情報（イベント・日程）を、フォームで使う形にそろえ、
// 画面の上に出す説明文を作ります（Firebase を使わない）。
import { ensureTrimmedString } from "./string-utils.js";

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

export const CONTEXT_DESCRIPTION_SUFFIX = "気になることや相談したいことをお気軽にお寄せください。";
export const DEFAULT_CONTEXT_DESCRIPTION =
  `こちらは【なんでも相談ラジオ】の質問受付フォームです。${CONTEXT_DESCRIPTION_SUFFIX}`;

/**
 * 画面上部に表示する挨拶文の定型フレーズを生成します。
 * @param {string} eventName
 * @returns {string}
 */
export function buildContextDescription(eventName) {
  const trimmedEventName = ensureTrimmedString(eventName);
  if (!trimmedEventName) {
    return DEFAULT_CONTEXT_DESCRIPTION;
  }
  return `こちらは「${trimmedEventName}」の中で行われる【なんでも相談ラジオ】の質問受付フォームです。${CONTEXT_DESCRIPTION_SUFFIX}`;
}
