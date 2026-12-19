// side-telops.js: 右サイドテロップ（日程ごとの文言と、表示中の番号）を Firebase で読み書きします。
import { onValue, serverTimestamp, update, getSideTelopsRef } from "../../scripts/shared/firebase/client.js";

/**
 * その日程の右サイドテロップを購読します。
 * @param {string} eventId
 * @param {string} scheduleId
 * @param {(right: { items?: unknown, activeIndex?: unknown } | null) => void} onData まだ無ければ null
 * @param {(error: unknown) => void} onError
 * @returns {() => void} 購読をやめる
 */
export function watchSideTelops(eventId, scheduleId, onData, onError) {
  return onValue(
    getSideTelopsRef(eventId, scheduleId),
    (snapshot) => onData(snapshot?.exists?.() ? snapshot.val()?.right || {} : null),
    onError
  );
}

/** その日程の文言と表示中の番号を書きます */
export function saveSideTelops(eventId, scheduleId, items, activeIndex) {
  return update(getSideTelopsRef(eventId, scheduleId), {
    right: { items, activeIndex, updatedAt: serverTimestamp() }
  });
}
