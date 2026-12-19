// operator-chat.js: オペレーターチャットのメッセージ（operatorChat/messages）と、どこまで読んだか（operatorChat/reads/{uid}）の読み書きです。
import {
  database,
  ref,
  operatorChatMessagesRef,
  onValue,
  push,
  set,
  serverTimestamp,
  query,
  orderByChild,
  limitToLast,
  remove,
  child
} from "../../scripts/shared/firebase/client.js";
import { operatorChatReadPath } from "../../scripts/shared/rtdb-paths.js";
import { normalizeChatMessages } from "../events/chat-state.js";

const MESSAGE_LIMIT = 200;

/**
 * 新しい方から200件のメッセージを購読します（古い順に並べて渡す）。止める関数を返す。
 * @param {(messages: object[]) => void} onMessages
 * @param {(error: unknown) => void} onError
 */
export function watchChatMessages(onMessages, onError) {
  return onValue(
    query(operatorChatMessagesRef, orderByChild("timestamp"), limitToLast(MESSAGE_LIMIT)),
    (snapshot) => onMessages(normalizeChatMessages(snapshot.val())),
    onError
  );
}

/**
 * メッセージを送ります。
 * @param {{ uid: string, displayName?: string, email?: string }} user
 * @param {string} text
 * @param {{ id: string, author: string, message: string } | null} replyTo 引用するメッセージ
 */
export async function sendChatMessage(user, text, replyTo) {
  const payload = {
    uid: user.uid,
    displayName: user.displayName || "",
    email: user.email || "",
    message: text,
    timestamp: serverTimestamp()
  };
  if (replyTo) payload.replyTo = replyTo;
  await set(push(operatorChatMessagesRef), payload);
}

/** 自分のメッセージを取り消します */
export async function deleteChatMessage(messageId) {
  await remove(child(operatorChatMessagesRef, messageId));
}

/**
 * その人が、どこまで読んだかを購読します。止める関数を返す。
 * @param {string} uid
 * @param {(read: { lastReadId: string, lastReadTimestamp: number }) => void} onChange
 */
export function watchChatReadMarker(uid, onChange) {
  return onValue(
    ref(database, operatorChatReadPath(uid)),
    (snapshot) => {
      const value = snapshot.val();
      const timestamp = Number(value?.lastReadMessageTimestamp);
      onChange({
        lastReadId: typeof value?.lastReadMessageId === "string" ? value.lastReadMessageId : "",
        lastReadTimestamp: Number.isFinite(timestamp) ? timestamp : 0
      });
    },
    (error) => console.error("チャットの既読を購読できませんでした", error)
  );
}

/** どこまで読んだかを残します（ほかの端末と揃える） */
export async function saveChatReadMarker(uid, { lastReadId, lastReadTimestamp }) {
  const payload = { lastReadMessageId: lastReadId, updatedAt: serverTimestamp() };
  if (lastReadTimestamp > 0) payload.lastReadMessageTimestamp = lastReadTimestamp;
  await set(ref(database, operatorChatReadPath(uid)), payload);
}
