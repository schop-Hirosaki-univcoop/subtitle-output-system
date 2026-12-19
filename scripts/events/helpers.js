// helpers.js: イベント管理機能で共有するフォーマットやバリデーションの補助関数集です。

/**
 * Dateオブジェクトから input[type="datetime-local"] 用の文字列表現を作ります。
 * @param {Date} date
 * @returns {string}
 */
export const formatDateTimeLocal = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

/**
 * エラーメッセージをコンソールに整形して出力します。
 * @param {string} context
 * @param {unknown} error
 */
export const logError = (context, error) => {
  const detail =
    error && typeof error === "object" && "message" in error && error.message
      ? error.message
      : String(error ?? "不明なエラー");
  if (typeof console !== "undefined" && typeof console.error === "function") {
    console.error(`${context}: ${detail}`, error);
  }
};

/**
 * 指定ミリ秒だけ遅延するPromiseを返します。
 * @param {number} [ms]
 * @returns {Promise<void>}
 */
export const wait = (ms = 0) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
