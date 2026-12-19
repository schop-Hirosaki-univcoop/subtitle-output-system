// pickup-questions.js: Pick Up Question を Firebase で読み書きします（購読は質問の一覧と同じ event-question-source.js）。
import { pickupQuestionsRef, database, ref, update, get } from "../../scripts/shared/firebase/client.js";
import { pickupQuestionPath, questionStatusEventPath, questionStatusEntryPath } from "../../scripts/shared/rtdb-paths.js";
import { pickupStatusScheduleIds } from "../lib/pickup.js";

/** questions/pickup を読み直します（「再読み込み」） */
export async function readPickupQuestions() {
  const snapshot = await get(pickupQuestionsRef);
  return snapshot?.exists?.() ? snapshot.val() || {} : {};
}

/**
 * Pick Up を書き、その日程の状態を作る・更新日時を変えます。
 * @param {string} uid
 * @param {object} record createPickupRecord で作ったもの
 * @param {{ eventId: string, scheduleId: string, hasStatus: boolean, now: number } | null} status 日程が決まっていなければ null
 */
export function savePickupQuestion(uid, record, status) {
  const updates = { [pickupQuestionPath(uid)]: record };
  if (status?.eventId && status?.scheduleId) {
    const path = questionStatusEntryPath(status.eventId, status.scheduleId, uid);
    // 状態に置けるのは answered・selecting・updatedAt だけ（Pick Up かどうかは questions/pickup にあるかで分かる）
    if (status.hasStatus) {
      // すでに状態があれば、回答済み・選択中を残して更新日時だけ書き換える
      updates[`${path}/updatedAt`] = status.now;
    } else {
      updates[path] = { answered: false, selecting: false, updatedAt: status.now };
    }
  }
  return update(ref(database), updates);
}

/** Pick Up と、そのイベントのすべての日程に置いた状態を消します */
export async function deletePickupQuestion(uid, eventId) {
  const trimmed = String(uid || "").trim();
  // 空だとルートへの書き込みになる
  if (!trimmed) throw new Error("UIDが不明です。");
  const updates = { [pickupQuestionPath(trimmed)]: null };
  if (eventId) {
    try {
      const snapshot = await get(ref(database, questionStatusEventPath(eventId)));
      pickupStatusScheduleIds(snapshot.val(), trimmed).forEach((scheduleId) => {
        updates[questionStatusEntryPath(eventId, scheduleId, trimmed)] = null;
      });
    } catch (error) {
      // 状態を読めなくても、Pick Up そのものは消す
      console.warn("Pick Up の状態を読めませんでした", error);
    }
  }
  await update(ref(database), updates);
}
