// display-key.js: イベントのディスプレイの合言葉（オペレーターだけが読み書きできる）と、ディスプレイの URL です。
import { database, ref, get, set } from "./firebase/client.js";
import { displayKeyPath } from "../lib/rtdb-paths.js";
import { generateDisplayKey, isDisplayKey, buildDisplayUrl } from "../lib/display-key.js";

/** イベントの合言葉を返します。まだ無ければ作って保存する */
export async function ensureDisplayKey(eventId) {
  const keyRef = ref(database, displayKeyPath(eventId));
  const snapshot = await get(keyRef);
  const current = snapshot.exists() ? snapshot.val() : "";
  if (isDisplayKey(current)) return current;
  const created = generateDisplayKey();
  await set(keyRef, created);
  return created;
}

/**
 * ディスプレイの URL（イベントと合言葉）。OBS のブラウザソースに貼る
 * @param {string} eventId
 * @param {string} [page] display.html か display2.html（質問拡大版）。合言葉はどちらも同じ
 */
export async function getDisplayUrlForEvent(eventId, page = "display.html", href = window.location.href) {
  const id = String(eventId || "").trim();
  if (!id) return "";
  return buildDisplayUrl(new URL(page, href).toString(), id, await ensureDisplayKey(id));
}
