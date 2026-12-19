// datetime-local.js: input[type="datetime-local"] に入れる形の日時の文字列（Vue にも DOM にも依存しない）。

/**
 * @param {Date} date
 * @returns {string} 例「2026-12-19T10:00」（その端末の時刻で）
 */
export function formatDateTimeLocal(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
