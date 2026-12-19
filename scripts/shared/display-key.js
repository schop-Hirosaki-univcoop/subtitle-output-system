// display-key.js: ディスプレイの合言葉（表示URLの key）を作ります。
// 合言葉はイベントごとに1つ（displayKeys/{eventId}）。日付や日程では変わらず、期限もありません。
// ルールは長さ 32〜128 文字を求めます（firebase.rules.json の displayKeys）。

const KEY_BYTES = 24;

/** 合言葉の形か（英数字と - _ だけで 32〜128 文字） */
export function isDisplayKey(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(value);
}

/**
 * 新しい合言葉（URL にそのまま入る 32 文字）を作ります。
 * @param {{ getRandomValues: (array: Uint8Array) => Uint8Array }} [cryptoSource]
 */
export function generateDisplayKey(cryptoSource = globalThis.crypto) {
  const bytes = cryptoSource.getRandomValues(new Uint8Array(KEY_BYTES));
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * ディスプレイの URL を作ります（evt と key）。
 * @param {string} baseUrl display.html の URL
 * @param {string} eventId
 * @param {string} key
 */
export function buildDisplayUrl(baseUrl, eventId, key) {
  const url = new URL(baseUrl);
  url.searchParams.set("evt", eventId);
  if (key) {
    url.searchParams.set("key", key);
  }
  return url.toString();
}
