// schedule-form.js: 日程のダイアログの入力を確かめて、保存する値にします（Vue にも Firebase にも依存しない）。
import { ensureString } from "../../scripts/shared/text.js";
import { normalizeKey } from "../../scripts/shared/admin-utils.js";
import { formatDateTimeLocal } from "../../scripts/events/helpers.js";
import { normalizeDateInputValue } from "../events/schedule-dialog-state.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {{ label?: string, location?: string, date?: string, start?: string, end?: string, recruitGl?: boolean }} input
 * @returns {{ label: string, location: string, date: string, startValue: string, endValue: string, recruitGl: boolean }}
 *   終わりが始まりと同じか前なら、翌日の時刻にする。入力が足りなければ、画面に出す文で投げる
 */
export function resolveScheduleFormValues({ label, location, date, start, end, recruitGl = true }) {
  const trimmedLabel = normalizeKey(label || "");
  if (!trimmedLabel) {
    throw new Error("日程の表示名を入力してください。");
  }
  const normalizedDate = normalizeDateInputValue(date);
  if (!normalizedDate) {
    throw new Error("日付を入力してください。");
  }
  const startTime = ensureString(start);
  const endTime = ensureString(end);
  if (!startTime || !endTime) {
    throw new Error("開始と終了の時刻を入力してください。");
  }
  const startDate = new Date(`${normalizedDate}T${startTime}`);
  const endDate = new Date(`${normalizedDate}T${endTime}`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new Error("開始・終了時刻の形式が正しくありません。");
  }
  if (endDate.getTime() <= startDate.getTime()) {
    endDate.setTime(endDate.getTime() + DAY_MS);
  }
  return {
    label: trimmedLabel,
    location: ensureString(location).trim(),
    date: normalizedDate,
    startValue: formatDateTimeLocal(startDate),
    endValue: formatDateTimeLocal(endDate),
    recruitGl: Boolean(recruitGl)
  };
}
