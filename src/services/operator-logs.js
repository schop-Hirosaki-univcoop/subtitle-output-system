// operator-logs.js: 操作ログを Firebase から読みます（取るのと、更新の通知の購読）。
import { database, updateTriggerRef, onValue, ref, get, query, orderByChild, limitToLast } from "../../scripts/shared/firebase/client.js";
import { startAt } from "../../scripts/shared/firebase/sdk-database.js";
import { LOGS_HISTORY_PATH } from "../../scripts/shared/rtdb-paths.js";
import { normalizeLogEntry } from "../lib/log-entry.js";

function snapshotToRows(snapshot) {
  const branch = snapshot?.exists?.() ? snapshot.val() : {};
  const rows = branch && typeof branch === "object" ? Object.entries(branch).map(([id, entry]) => normalizeLogEntry(id, entry)) : [];
  rows.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  return rows;
}

/** 直近の limit 件（古い順） */
export async function fetchRecentLogs(limit) {
  return snapshotToRows(await get(query(ref(database, LOGS_HISTORY_PATH), orderByChild("timestamp"), limitToLast(limit))));
}

/** timestamp 以降のログ（古い順。timestamp ちょうどのものも含む） */
export async function fetchLogsSince(timestamp) {
  return snapshotToRows(await get(query(ref(database, LOGS_HISTORY_PATH), orderByChild("timestamp"), startAt(timestamp))));
}

/**
 * 更新の通知（GAS がログを書いたら変わる）を購読します。
 * @param {() => void} onUpdate
 * @returns {() => void} 購読をやめる
 */
export function watchLogUpdates(onUpdate) {
  return onValue(updateTriggerRef, (snapshot) => {
    if (snapshot.exists()) onUpdate();
  });
}
