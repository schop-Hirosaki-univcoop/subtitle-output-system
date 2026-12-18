// display-session-signature.js: ディスプレイのセッションのうち、画面の表示に関わる中身だけを比べるための署名です。
// ディスプレイは 20 秒ごとに期限（expiresAt・lastSeenAt）を延ばす。その書き込みだけで一覧などを作り直さないために使う。

/** 期限や在席の記録など、書き込まれるたびに変わるが表示には関わらない項目 */
export const VOLATILE_SESSION_KEYS = Object.freeze([
  "expiresAt",
  "lastSeenAt",
  "presenceUpdatedAt",
  "lastPresenceReason",
  "lastPresenceUid",
  "lastPresenceClientTimestamp"
]);

const stableStringify = (value) => {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
    .join(",")}}`;
};

/**
 * 有効なセッションの一覧から、表示に関わる中身だけの署名を作ります。
 * @param {Array<{ uid: string, session: object }>} activeSessions
 * @param {object | null} representative 代表のセッション（どれを代表にしたかも表示に関わる）
 * @returns {string}
 */
export function displaySessionSignature(activeSessions, representative) {
  const strip = (session) => {
    if (!session || typeof session !== "object") return null;
    const copy = { ...session };
    VOLATILE_SESSION_KEYS.forEach((key) => delete copy[key]);
    return copy;
  };
  const sessions = (Array.isArray(activeSessions) ? activeSessions : [])
    .map(({ uid, session }) => ({ uid, session: strip(session) }))
    .sort((a, b) => String(a.uid).localeCompare(String(b.uid)));
  return stableStringify({ sessions, representative: representative ? String(representative.uid || "") : "" });
}
