// display-key.js: イベントのディスプレイの合言葉（オペレーターだけが読み書きできる）と、ディスプレイの URL です。
import { database, ref, get, set } from "../../scripts/shared/firebase/client.js";
import { displayKeyPath } from "../../scripts/shared/rtdb-paths.js";
import { generateDisplayKey, isDisplayKey, buildDisplayUrl } from "../../scripts/shared/display-key.js";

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

/** ディスプレイの URL（イベントと合言葉）。OBS のブラウザソースに貼る */
export async function getDisplayUrlForEvent(eventId, href = window.location.href) {
  const id = String(eventId || "").trim();
  if (!id) return "";
  return buildDisplayUrl(new URL("display.html", href).toString(), id, await ensureDisplayKey(id));
}
