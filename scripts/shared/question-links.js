// question-links.js: 質問フォームの「日程ごとの共通リンク」に関する純粋な関数。
//
// 質問フォームのリンクは `question-form.html?token=…` の形で、token は
// questionIntake/tokens/{token} に { eventId, scheduleId, participantId: "", groupNumber: "" } として保存する。
// 日程ごとに1つだけ発行し、その token を questionIntake/scheduleTokens/{eventId}/{scheduleId} に記録する
// （scheduleTokens は管理者だけが読める。schedules は誰でも読めるので、そこには置かない）。
// 以前は参加者ごとにリンクを発行していたが、参加者リストの廃止に伴い日程ごとの共通リンクにした。

export const QUESTION_FORM_PAGE_PATH = "question-form.html";
// GAS（resolveParticipantMailForToken_ など）と同じ形式
export const QUESTION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{12,128}$/;

function base64UrlFromBytes(bytes) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * 推測できない token（32文字）を作ります。
 * @param {{ getRandomValues: (array: Uint8Array) => Uint8Array }} cryptoObj
 * @returns {string}
 */
export function generateQuestionToken(cryptoObj = globalThis.crypto) {
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("安全な乱数が使えないため、リンクを発行できません。");
  }
  const bytes = new Uint8Array(24);
  cryptoObj.getRandomValues(bytes);
  return base64UrlFromBytes(bytes).slice(0, 32);
}

/**
 * 共通リンクの token レコードを作ります（ルールの .validate を満たす形）。
 * @param {{ eventId: string, scheduleId: string, now: number }} params
 */
export function buildSharedTokenRecord({ eventId, scheduleId, now }) {
  return {
    eventId: String(eventId || "").trim(),
    scheduleId: String(scheduleId || "").trim(),
    participantId: "",
    groupNumber: "",
    createdAt: now,
    updatedAt: now
  };
}

/**
 * token レコードが、この日程の有効な共通リンクかどうか。
 * @param {unknown} record
 * @param {{ eventId: string, scheduleId: string, now: number }} params
 */
export function isUsableSharedToken(record, { eventId, scheduleId, now }) {
  if (!record || typeof record !== "object") return false;
  if (record.revoked === true) return false;
  const expiresAt = Number(record.expiresAt || 0);
  if (expiresAt && expiresAt < now) return false;
  return (
    String(record.eventId || "").trim() === String(eventId || "").trim() &&
    String(record.scheduleId || "").trim() === String(scheduleId || "").trim() &&
    !String(record.participantId || "").trim()
  );
}

/**
 * 質問フォームの URL を作ります。
 * @param {string} baseHref - 基準にする URL（通常は window.location.href）
 * @param {string} token
 */
export function buildQuestionFormUrl(baseHref, token) {
  const url = new URL(QUESTION_FORM_PAGE_PATH, baseHref);
  url.searchParams.set("token", token);
  return url.toString();
}
