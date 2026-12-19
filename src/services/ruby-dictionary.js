// ruby-dictionary.js: ルビ辞書（dictionary/{uid}）を Firebase で読み書きします。形と長さは firebase.rules.json の dictionary が確かめる。
// 書き込むと、購読（watchDictionary）にすぐ届く。書き込みが拒まれたら、Firebase が届けたものを元に戻す。
import { database, dictionaryRef, onValue, ref, update, get } from "../../scripts/shared/firebase/client.js";
import { dictionaryEntryPath } from "../../scripts/shared/rtdb-paths.js";

/** 辞書を購読します。@returns {() => void} やめる */
export function watchDictionary(onData, onError) {
  return onValue(dictionaryRef, (snapshot) => onData(snapshot.val() || {}), onError);
}

/** 辞書を読み直します（「再読み込み」） */
export async function readDictionary() {
  const snapshot = await get(dictionaryRef);
  return snapshot?.exists?.() ? snapshot.val() || {} : {};
}

/**
 * 語句を書きます（まとめて1回で）。
 * @param {Array<{ uid: string, term: string, ruby: string, enabled: boolean }>} entries
 */
export function saveDictionaryEntries(entries, now = Date.now()) {
  const updates = {};
  entries.forEach(({ uid, term, ruby, enabled }) => {
    updates[dictionaryEntryPath(uid)] = { uid, term, ruby, enabled: Boolean(enabled), updatedAt: now };
  });
  return update(ref(database), updates);
}

/** 語句を消します（まとめて1回で） */
export function deleteDictionaryEntries(uids) {
  const updates = {};
  uids.filter(Boolean).forEach((uid) => {
    updates[dictionaryEntryPath(String(uid))] = null;
  });
  return update(ref(database), updates);
}
