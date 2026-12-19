// question-edit.js: 質問の原稿（question）を Firebase で書き直します。
import { database, ref, update } from "../../scripts/shared/firebase/client.js";
import { normalQuestionPath, pickupQuestionPath } from "../../scripts/shared/rtdb-paths.js";

/**
 * @param {string} uid
 * @param {boolean} isPickup Pick Up Question なら questions/pickup、ほかは questions/normal
 * @param {string} question
 */
export function saveQuestionText(uid, isPickup, question) {
  const path = isPickup ? pickupQuestionPath(uid) : normalQuestionPath(uid);
  return update(ref(database, path), { question, updatedAt: Date.now() });
}
