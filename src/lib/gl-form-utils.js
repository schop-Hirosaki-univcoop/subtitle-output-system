// gl-form-utils.js: GLフォーム用のユーティリティ関数と定数
import { ensureString } from "./text.js";

/**
 * カスタムオプションの値
 */
export const CUSTOM_OPTION_VALUE = "__custom";

/**
 * タイムスタンプをパース
 * @param {*} value - パースする値
 * @returns {number} タイムスタンプ（ミリ秒）
 */
export function parseTimestamp(value) {
  if (!value) return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric;
  }
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    return 0;
  }
  return date.getTime();
}

/**
 * 期間をフォーマット
 * @param {number|string} startAt - 開始時刻
 * @param {number|string} endAt - 終了時刻
 * @returns {string} フォーマットされた期間文字列
 */
export function formatPeriod(startAt, endAt) {
  if (!startAt && !endAt) {
    return "";
  }
  const formatter = new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
  if (startAt && endAt) {
    return `${formatter.format(new Date(startAt))} 〜 ${formatter.format(new Date(endAt))}`;
  }
  if (startAt) {
    return `${formatter.format(new Date(startAt))} から募集開始`;
  }
  return `${formatter.format(new Date(endAt))} まで募集`;
}

/**
 * スケジュール範囲をフォーマット
 * @param {number} startAt - 開始時刻
 * @param {number} endAt - 終了時刻
 * @param {string} fallbackDate - フォールバック日付
 * @returns {string} フォーマットされた範囲文字列
 */
export function formatShiftRange(startAt, endAt, fallbackDate) {
  const shiftDateFormatter = new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    weekday: "short"
  });
  
  const scheduleTimeFormatter = new Intl.DateTimeFormat("ja-JP", {
    hour: "2-digit",
    minute: "2-digit"
  });
  
  const hasStartTime = Number.isFinite(startAt) && startAt > 0;
  const hasEndTime = Number.isFinite(endAt) && endAt > 0;
  if (hasStartTime && hasEndTime) {
    const start = new Date(startAt);
    const end = new Date(endAt);
    const startDateText = shiftDateFormatter.format(start);
    const endDateText = shiftDateFormatter.format(end);
    const startTimeText = scheduleTimeFormatter.format(start);
    const endTimeText = scheduleTimeFormatter.format(end);
    if (startDateText === endDateText) {
      return `${startDateText} ${startTimeText}〜${endTimeText}`;
    }
    return `${startDateText} ${startTimeText} 〜 ${endDateText} ${endTimeText}`;
  }
  if (hasStartTime) {
    const start = new Date(startAt);
    return `${shiftDateFormatter.format(start)} ${scheduleTimeFormatter.format(start)}`;
  }
  if (hasEndTime) {
    const end = new Date(endAt);
    return `${shiftDateFormatter.format(end)} ${scheduleTimeFormatter.format(end)}`;
  }
  const rawDateText = ensureString(fallbackDate);
  if (!rawDateText) {
    return "";
  }
  const parsed = Date.parse(rawDateText);
  if (!Number.isNaN(parsed)) {
    const date = new Date(parsed);
    // 日付のみの場合は時刻を表示しない（時間情報がない場合）
    // ISO形式の日付文字列（YYYY-MM-DD）の場合は時刻部分を表示しない
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDateText)) {
      return shiftDateFormatter.format(date);
    }
    // 時刻情報がある場合のみ時刻を表示
    const hasTimeInfo = date.getHours() !== 0 || date.getMinutes() !== 0 || date.getSeconds() !== 0 || date.getMilliseconds() !== 0;
    if (hasTimeInfo) {
      return `${shiftDateFormatter.format(date)} ${scheduleTimeFormatter.format(date)}`;
    }
    return shiftDateFormatter.format(date);
  }
  return rawDateText;
}

/**
 * スケジュールオプションをフォーマット
 * @param {Object} schedule - スケジュールオブジェクト
 * @returns {string} フォーマットされたオプション文字列
 */
export function formatScheduleOption(schedule) {
  const fallbackDate = ensureString(schedule.date);
  const rangeText = ensureString(formatShiftRange(schedule.startAt, schedule.endAt, fallbackDate));
  const labelText = ensureString(schedule.label);
  if (rangeText && labelText && !rangeText.includes(labelText)) {
    return `${rangeText}（${labelText}）`;
  }
  return rangeText || labelText || ensureString(schedule.id);
}

/**
 * スケジュールデータをパース
 * @param {*} raw - 生データ
 * @returns {Array} パースされたスケジュールデータの配列
 */
export function parseSchedules(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((schedule) => ({
        id: ensureString(schedule?.id),
        label: ensureString(schedule?.label || schedule?.date || schedule?.id),
        date: ensureString(schedule?.date),
        startAt: parseTimestamp(schedule?.startAt),
        endAt: parseTimestamp(schedule?.endAt),
        recruitGl: schedule?.recruitGl !== false
      }))
      .filter((entry) => entry.id);
  }
  if (typeof raw === "object") {
    return Object.entries(raw)
      .map(([id, schedule]) => {
        const scheduleId = ensureString(schedule?.id) || ensureString(id);
        return {
          id: scheduleId,
          label: ensureString(schedule?.label || schedule?.date || scheduleId || id),
          date: ensureString(schedule?.date || schedule?.startAt || ""),
          startAt: parseTimestamp(schedule?.startAt),
          endAt: parseTimestamp(schedule?.endAt),
          recruitGl: schedule?.recruitGl !== false
        };
      })
      .filter((entry) => entry.id);
  }
  return [];
}

/**
 * イベントの最終日（いちばん遅い日程の日付）を返します。学年をいつの時点で答えてもらうかに使います。
 * 日程の終わり（endAt）、始まり（startAt）、日付（date の YYYY-MM-DD）の順に見ます。日付はローカル時刻（日本時間）で決めます。
 * @param {Array<{ date?: string, startAt?: number, endAt?: number }>} schedules parseSchedules の結果
 * @returns {{ year: number, month: number, day: number } | null}
 */
export function resolveLastEventDate(schedules) {
  let latest = null;
  for (const schedule of Array.isArray(schedules) ? schedules : []) {
    let candidate = null;
    const timestamp = Number(schedule?.endAt) || Number(schedule?.startAt) || 0;
    if (timestamp > 0) {
      const date = new Date(timestamp);
      candidate = { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
    } else {
      const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(ensureString(schedule?.date));
      if (match) {
        candidate = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
      }
    }
    if (!candidate) continue;
    const key = candidate.year * 10000 + candidate.month * 100 + candidate.day;
    const latestKey = latest ? latest.year * 10000 + latest.month * 100 + latest.day : -1;
    if (key > latestKey) latest = candidate;
  }
  return latest;
}

/**
 * 日付を「2026年12月19日」の形にします。
 * @param {{ year: number, month: number, day: number } | null} date
 * @returns {string}
 */
export function formatJapaneseDate(date) {
  return date ? `${date.year}年${date.month}月${date.day}日` : "";
}
