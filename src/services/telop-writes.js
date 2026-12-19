// telop-writes.js: テロップの送出・送出クリア・未回答に戻すときの、Firebase の読み書きです。
import { database, ref, update, get, getNowShowingRef } from "../../scripts/shared/firebase/client.js";
import { pickupQuestionPath } from "../../scripts/shared/rtdb-paths.js";

/** その日程で表示中のもの（nowShowing）を読みます */
export async function readNowShowing(eventId, scheduleId) {
  const snapshot = await get(getNowShowingRef(eventId, scheduleId));
  return snapshot.val();
}

/** ルートからのパスで、まとめて1回で書きます（質問の状態と nowShowing を一緒に） */
export function writeRootUpdates(updates) {
  return update(ref(database), updates);
}

/** その uid の Pick Up Question があるか */
export async function pickupQuestionExists(uid) {
  const snapshot = await get(ref(database, pickupQuestionPath(uid)));
  return snapshot.exists();
}
