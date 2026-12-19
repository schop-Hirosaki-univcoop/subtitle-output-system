// ui-helpers.js: 読み込み中の表示（ローダー）です。

// ============================================================================
// ローダー機能
// ============================================================================

/**
 * ローディングオーバーレイを表示します。
 * @param {object} app - OperatorAppインスタンス
 * @param {string} message - 表示するメッセージ
 */
export function showLoader(app, message) {
  if (app.dom.loadingOverlay) app.dom.loadingOverlay.removeAttribute("hidden");
  updateLoader(app, message);
  document.body?.setAttribute("aria-busy", "true");
}

/**
 * ローディングメッセージを更新します。
 * @param {object} app - OperatorAppインスタンス
 * @param {string} message - 表示するメッセージ
 */
export function updateLoader(app, message) {
  if (message && app.dom.loadingText) app.dom.loadingText.textContent = message;
}

/**
 * ローディングオーバーレイを非表示にします。
 * @param {object} app - OperatorAppインスタンス
 */
export function hideLoader(app) {
  if (app.dom.loadingOverlay) app.dom.loadingOverlay.setAttribute("hidden", "");
  document.body?.removeAttribute("aria-busy");
}

/**
 * 読み込み中の段階を進めます（文を入れ替える。段階の一覧は出さない）。
 * @param {object} app - OperatorAppインスタンス
 * @param {number} _stepIndex - 段階の番号（呼び出し側の目印。表示には使わない）
 * @param {string} message - 表示するメッセージ
 */
export function setLoaderStep(app, _stepIndex, message) {
  updateLoader(app, message);
}

/**
 * 読み込みの段階を終えます。
 * @param {object} app - OperatorAppインスタンス
 * @param {string} message - 表示するメッセージ（デフォルト: "準備完了"）
 */
export function finishLoaderSteps(app, message = "準備完了") {
  updateLoader(app, message);
}
