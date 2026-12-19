// display-sessions.js: ディスプレイのセッションが、いま有効かを決めます（Firebase を使わない）。

/**
 * 有効なセッションか（status が active で、期限がまだ来ていない）。
 * セッションの一覧は購読で値が届いたときにしか新しくならないので、使うたびにこれで確かめる
 * （閉じたディスプレイのセッションは消えずに期限切れで残り、ほかに変化が無いと値が届かないため）。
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
