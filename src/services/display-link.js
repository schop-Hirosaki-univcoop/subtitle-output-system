// display-link.js: テロップ操作から見たディスプレイ（display.html）の、Firebase とページの読み取りです。
// - ページ（display.html）があるか
// - 選んでいるイベントのセッション（render/events/{eventId}/sessions）と、在席（render/displayPresence）の購読
// - 扱っている日程の表示の状態（render/events/{eventId}/{scheduleId}）の購読
import {
  database,
  ref,
  onValue,
  remove,
  displayPresenceRootRef,
  getDisplayPresenceEntryRef,
  getRenderRef
} from "../../scripts/shared/firebase/client.js";
import { displaySessionsPath } from "../../scripts/shared/rtdb-paths.js";

/**
 * display.html があるかを確かめます。HEAD が使えないサーバーでは GET で確かめる。
 * @returns {Promise<boolean | null>} 分からなかったら null
 */
export async function probeDisplayAsset() {
  if (typeof window === "undefined" || typeof fetch !== "function") return true;
  let url;
  try {
    url = new URL("display.html", window.location.href).toString();
  } catch {
    return true;
  }
  const request = (method) => fetch(url, { method, cache: "no-store", credentials: "same-origin" });
  try {
    const head = await request("HEAD");
    if (head.status === 404) return false;
    if (head.ok) return true;
    if (head.status !== 405 && head.status !== 501) return null;
  } catch {
    // GET で確かめ直す
  }
  try {
    const get = await request("GET");
    if (get.status === 404) return false;
    return get.ok ? true : null;
  } catch {
    return null;
  }
}

/** そのイベントのディスプレイのセッションを購読します。@returns {() => void} */
export function watchDisplaySessions(eventId, onData, onError) {
  return onValue(ref(database, displaySessionsPath(eventId)), (snapshot) => onData(snapshot.val() || null), onError);
}

/** ディスプレイの在席を購読します。@returns {() => void} */
export function watchDisplayPresence(onData, onError) {
  return onValue(displayPresenceRootRef, (snapshot) => onData(snapshot.val()), onError);
}

/** 古い在席を消します（失敗しても気にしない） */
export function removeDisplayPresence(uid) {
  return remove(getDisplayPresenceEntryRef(uid)).catch(() => {});
}

/**
 * その日程の表示の状態（phase・nowShowing・updatedAt）を購読します。
 * @param {(value: object | null, exists: boolean) => void} onData
 * @returns {() => void}
 */
export function watchRenderState(eventId, scheduleId, onData, onError) {
  return onValue(
    getRenderRef(eventId, scheduleId),
    (snapshot) => {
      const exists = typeof snapshot?.exists === "function" ? snapshot.exists() : false;
      onData(exists ? snapshot.val() : null, exists);
    },
    onError
  );
}
