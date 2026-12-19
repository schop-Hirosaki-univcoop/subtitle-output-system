// faculty-catalog.js: 全体で共通の学部・学科の一覧（glIntake/facultyCatalog）の購読と保存です。
import { glIntakeFacultyCatalogRef, onValue, set, serverTimestamp } from "../../scripts/shared/firebase/client.js";
import { ensureString } from "../../scripts/shared/text.js";

/**
 * 学部・学科の一覧を購読します。止める関数を返す。
 * @param {(raw: object) => void} onChange 届いた値（そのまま）
 * @param {(error: unknown) => void} onError
 */
export function watchFacultyCatalog(onChange, onError) {
  return onValue(glIntakeFacultyCatalogRef, (snapshot) => onChange(snapshot.val() || {}), onError);
}

/** 学部・学科の一覧を保存します（保存した人と時刻も書く） */
export async function saveFacultyCatalog(faculties, user) {
  await set(glIntakeFacultyCatalogRef, {
    faculties,
    updatedAt: serverTimestamp(),
    updatedByUid: ensureString(user?.uid),
    updatedByName: ensureString(user?.displayName) || ensureString(user?.email)
  });
}
