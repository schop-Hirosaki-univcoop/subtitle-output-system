// display-status.js: オペレーター画面から見た、ディスプレイ（display.html）の状態を決めます（Firebase も DOM も使わない）。
// 購読と時間の見張りは display-monitor.js。ここは、届いた値と「いまの時刻」から答えを出す関数だけ。
//   - ページ（display.html）があるか
//   - セッション（render/events/{eventId}/sessions/{uid}）のうち、有効なもの・代表・表示に関わる中身の署名
//   - 在席（render/displayPresence/{uid}）のうち、新しいもの
//   - 選んでいるイベントのディスプレイとつながっているか

import { buildScheduleKey, normalizeScheduleId } from "./channel-paths.js";

// --- ページ（display.html）があるか ---------------------------------------------
// 「確かめたか」「確かめている途中か」「あったか」を別々の旗で持つと、ありえない組み合わせ（確かめていないのに無い等）が作れるので、1つの文字列で持つ。

/** @typedef {"unchecked" | "checking" | "available" | "missing" | "unknown"} DisplayAssetStatus */

export const DISPLAY_ASSET = Object.freeze({
  UNCHECKED: "unchecked",
  CHECKING: "checking",
  AVAILABLE: "available",
  MISSING: "missing",
  /** 確かめたが、通信の失敗などで分からなかった（無いとは扱わない） */
  UNKNOWN: "unknown"
});

/**
 * 確かめた結果（true・false・それ以外）を状態にします。
 * @returns {DisplayAssetStatus}
 */
export function displayAssetStatusFrom(result) {
  if (result === true) return DISPLAY_ASSET.AVAILABLE;
  if (result === false) return DISPLAY_ASSET.MISSING;
  return DISPLAY_ASSET.UNKNOWN;
}

/** 無いと分かったか（送出を止める）。確かめる前や分からなかったときは false */
export function isDisplayAssetMissing(status) {
  return status === DISPLAY_ASSET.MISSING;
}

// --- セッション ----------------------------------------------------------------
// セッションの一覧は購読で値が届いたときにしか新しくならないので、使うたびに「いまの時刻」で確かめる
// （閉じたディスプレイのセッションは消えずに期限切れで残り、ほかに変化が無いと値が届かないため。B23）。

/**
 * 有効なセッションか（status が active で、期限がまだ来ていない）。
 * @param {{ status?: string, expiresAt?: number | string } | null | undefined} session
 * @param {number} now
 */
export function isLiveDisplaySession(session, now) {
  if (!session || typeof session !== "object") return false;
  return String(session.status || "").trim() === "active" && Number(session.expiresAt || 0) > now;
}

/** 有効なセッションだけを返します */
export function liveDisplaySessions(sessions, now) {
  return (Array.isArray(sessions) ? sessions : []).filter((session) => isLiveDisplaySession(session, now));
}

/**
 * 届いたセッションの一覧（uid ごと）から、有効なものと代表を選びます。
 * 代表は、日程の割り当て（GAS が日程の固定のときに書く assignment）があるものを先にする。
 * ディスプレイ自身の URL の日程を割り当てとみなすと、承認されていないのに「固定済み」と出て、承認し直せなかった（B18）。
 * @param {Record<string, object> | null} raw
 * @param {number} now
 * @returns {{ activeSessions: Array<{ uid: string, session: object }>, representative: object | null }}
 */
export function collectLiveSessions(raw, now) {
  const activeSessions = [];
  let representative = null;
  if (raw && typeof raw === "object") {
    for (const [uid, session] of Object.entries(raw)) {
      if (!isLiveDisplaySession(session, now)) continue;
      activeSessions.push({ uid, session });
      if (!representative || (!sessionAssignment(representative) && sessionAssignment(session))) {
        representative = session;
      }
    }
  }
  return { activeSessions, representative };
}

/** セッションの日程の割り当て（無ければ null） */
export function sessionAssignment(session) {
  return session?.assignment && typeof session.assignment === "object" ? session.assignment : null;
}

/**
 * 有効なセッションのうち、日程 scheduleKey の割り当てを持っていないもの（まだ承認されていないディスプレイ）があるか。
 * GAS は固定したときにつながっていたディスプレイだけを承認し、そのセッションに割り当てを書く。
 * あとからつないだディスプレイ（固定済みのあとに開いた display2.html など）は、割り当てが無く、表示の状態を書けない。
 * @param {Array<object>} sessions セッションの一覧
 * @param {string} scheduleKey 今の割り当ての日程（eventId::scheduleId）
 * @param {number} now
 */
export function hasUnapprovedLiveSession(sessions, scheduleKey, now) {
  const key = String(scheduleKey || "");
  if (!key) return false;
  return liveDisplaySessions(sessions, now).some((session) => {
    const assignment = sessionAssignment(session);
    if (!assignment) return true;
    return buildScheduleKey(assignment.eventId, normalizeScheduleId(assignment.scheduleId)) !== key;
  });
}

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
 * ディスプレイは 20 秒ごとに期限（expiresAt・lastSeenAt）を延ばす。その書き込みだけで一覧などを作り直さないために使う。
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

/** セッションの期限など（表示に関わらない項目）だけを写します。代入ではなく書き換えなので、質問一覧は読み直さない。 */
export function copyVolatileSessionFields(target, source) {
  if (!target || !source || typeof target !== "object") return;
  VOLATILE_SESSION_KEYS.forEach((key) => {
    if (key in source) target[key] = source[key];
  });
}

// --- 在席 ----------------------------------------------------------------------
// ディスプレイは在席に、最後に見えた時刻を書き続ける。新しいかは、届いたときではなく、使うたびに「いまの時刻」で決める。

/** この時間より前に見えたきりの在席は、古い（つながっていない）とする */
export const DISPLAY_PRESENCE_STALE_THRESHOLD_MS = 90_000;

/**
 * 届いた在席（uid ごと）を、使う項目だけの一覧にし、新しい順に並べます。
 * @param {Record<string, object> | null} raw
 * @returns {Array<{ uid: string, sessionId: string, eventId: string, seenAt: number }>}
 */
export function normalizeDisplayPresence(raw) {
  if (!raw || typeof raw !== "object") return [];
  const entries = [];
  for (const [key, payload] of Object.entries(raw)) {
    if (!payload || typeof payload !== "object") continue;
    const uid = String(key || "").trim();
    const sessionId = String(payload.sessionId || "").trim();
    if (!uid || !sessionId) continue;
    entries.push({
      uid,
      sessionId,
      // 古いディスプレイは eventId を書かず、channelEventId・assignmentEventId だけのことがある
      eventId: String(payload.eventId || payload.channelEventId || payload.assignmentEventId || "").trim(),
      seenAt: Math.max(Number(payload.lastSeenAt || 0) || 0, Number(payload.clientTimestamp || 0) || 0)
    });
  }
  return entries.sort((a, b) => b.seenAt - a.seenAt);
}

/** 古い在席か（一度も時刻が書かれていないものも古い） */
export function isDisplayPresenceStale(entry, now, threshold = DISPLAY_PRESENCE_STALE_THRESHOLD_MS) {
  return !entry?.seenAt || now - entry.seenAt > threshold;
}

// --- つながっているか ------------------------------------------------------------

/** 選んでいるイベントのものか（イベントを選んでいない・イベントの分からないセッションは、どれでもよい） */
function sessionMatchesEvent(session, activeEventId) {
  if (!activeEventId) return true;
  const sessionEventId = String(session?.eventId || "").trim();
  const assignmentEventId = String(sessionAssignment(session)?.eventId || "").trim();
  return !sessionEventId || sessionEventId === activeEventId || assignmentEventId === activeEventId;
}

/**
 * 選んでいるイベントのディスプレイとつながっているか。
 * 有効なセッションがあるか、新しい在席があれば、つながっているとする。
 * @param {{ sessions: object[], presence: Array<{ eventId: string, seenAt: number }>, activeEventId: string, now: number }} input
 */
export function hasDisplayConnection({ sessions, presence, activeEventId, now }) {
  const eventId = String(activeEventId || "").trim();
  if (liveDisplaySessions(sessions, now).some((session) => sessionMatchesEvent(session, eventId))) return true;
  return (Array.isArray(presence) ? presence : []).some(
    (entry) => !isDisplayPresenceStale(entry, now) && (!eventId || entry.eventId === eventId)
  );
}
