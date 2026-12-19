// host-presence.js: オペレーターの在席（operatorPresence/{eventId}/{sessionId}）の購読と、自分の在席の読み書きです。
// 自分の在席を書くのは events の画面だけ（#863）。何を書くかは src/lib/presence-entries.js、いつ書くかは src/composables/useHostPresence.js。
import {
  get,
  set,
  update,
  remove,
  serverTimestamp,
  onDisconnect,
  getOperatorPresenceEventRef,
  getOperatorPresenceEntryRef,
  operatorPresenceStore
} from "../../scripts/shared/firebase/client.js";
import { ensureString } from "../../scripts/shared/text.js";
import { generateShortId } from "../../scripts/shared/admin-utils.js";

/**
 * イベントの在席を購読します（テロップ操作と同じ1つの購読を使う。operator-presence-store.js）。止める関数を返す。
 * @param {string} eventId
 * @param {(raw: Record<string, object>) => void} onValue 中身はほかと共有しているので書き換えない
 */
export function watchOperatorPresence(eventId, onValue) {
  return operatorPresenceStore.watch(eventId, onValue, (error) => console.error("在席を購読できませんでした", error));
}

/** 在席を一度だけ読みます（購読の値がまだ届いていないとき） */
export async function fetchOperatorPresence(eventId) {
  try {
    const snapshot = await get(getOperatorPresenceEventRef(eventId));
    return snapshot.exists() ? snapshot.val() : {};
  } catch (error) {
    console.warn("在席を読めませんでした", error);
    return {};
  }
}

export function createSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return generateShortId("presence-");
}

// --- この端末に覚える sessionId（タブごと。使えなければこの端末の全体） ---

let storage;
function hostPresenceStorage() {
  if (storage !== undefined) return storage;
  storage = null;
  for (const candidate of [globalThis.sessionStorage, globalThis.localStorage]) {
    try {
      candidate.setItem("__events_host_presence_probe__", "1");
      candidate.removeItem("__events_host_presence_probe__");
      storage = candidate;
      break;
    } catch {
      // 使えないものは飛ばす
    }
  }
  return storage;
}

const storageKey = (uid, eventId) => (uid && eventId ? `events:host-presence:${uid}:${eventId}` : "");

export function loadStoredSessionId(uid, eventId) {
  const key = storageKey(ensureString(uid), ensureString(eventId));
  try {
    return key ? ensureString(hostPresenceStorage()?.getItem(key)) : "";
  } catch {
    return "";
  }
}

export function storeSessionId(uid, eventId, sessionId) {
  const key = storageKey(ensureString(uid), ensureString(eventId));
  try {
    if (key && sessionId) hostPresenceStorage()?.setItem(key, sessionId);
  } catch {
    // 覚えられなくても動く
  }
}

// --- 自分の在席を書く ---

let current = null; // { eventId, sessionId, disconnect }

/**
 * 自分の在席を書きます。前と別の場所（イベントか sessionId が違う）に書いていたら、そちらは消す。
 * 接続が切れたら消えるようにする。
 * @param {string} eventId
 * @param {string} sessionId
 * @param {object} presence src/lib/presence-entries.js の buildHostPresence
 */
export function writeHostPresence(eventId, sessionId, presence) {
  if (current && (current.eventId !== eventId || current.sessionId !== sessionId)) {
    clearHostPresence();
  }
  const entryRef = getOperatorPresenceEntryRef(eventId, sessionId);
  set(entryRef, { ...presence, sessionId, updatedAt: serverTimestamp(), clientTimestamp: Date.now(), reason: "state-change" }).catch(
    (error) => console.error("在席を書けませんでした", error)
  );
  if (!current) {
    let disconnect = null;
    try {
      disconnect = onDisconnect(entryRef);
      disconnect.remove().catch(() => {});
    } catch (error) {
      console.warn("接続が切れたときに在席を消す設定ができませんでした", error);
    }
    current = { eventId, sessionId, disconnect };
  }
}

/** 自分の在席の時刻だけを新しくします（まだ開いていることを知らせる） */
export function touchHostPresence() {
  if (!current) return;
  update(getOperatorPresenceEntryRef(current.eventId, current.sessionId), { clientTimestamp: Date.now() }).catch(() => {});
}

/** 自分の在席を消します */
export function clearHostPresence() {
  if (!current) return;
  const { eventId, sessionId, disconnect } = current;
  current = null;
  disconnect?.cancel().catch(() => {});
  remove(getOperatorPresenceEntryRef(eventId, sessionId)).catch(() => {});
}

/** 同じ人の古い在席（ほかの sessionId）を消します */
export function removeStaleHostSessions(eventId, sessionIds) {
  sessionIds.forEach((sessionId) => {
    remove(getOperatorPresenceEntryRef(eventId, sessionId)).catch(() => {});
  });
}
