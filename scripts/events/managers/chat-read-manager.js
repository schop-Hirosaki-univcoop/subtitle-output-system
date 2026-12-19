// chat-read-manager.js: オペレーターチャットの「どこまで読んだか」と未読の数を受け持ちます。
// 読んだ位置は RTDB の operatorChat/reads/{uid} に置き、ほかの端末と揃える。
// 未読があると、チャットの見出しとモバイルのボタンに印を出す（ui-renderer.js の refreshChatIndicators）。
// 数え方は src/events/chat-state.js の countUnreadMessages。
import { database, ref, onValue, set, serverTimestamp } from "../../shared/firebase/client.js";
import { operatorChatReadPath } from "../../shared/rtdb-paths.js";
import { countUnreadMessages } from "../../../src/events/chat-state.js";
import { logError } from "../helpers.js";

export class EventChatReadManager {
  /** @param {import('../app.js').EventAdminApp} app */
  constructor(app) {
    this.app = app;
    this.unsubscribe = null;
    this.reset();
    this.handleInteraction = this.handleInteraction.bind(this);
  }

  /** 中身を空にします（ログアウトやイベントの選び直し） */
  reset() {
    this.messages = [];
    this.lastReadId = "";
    this.lastReadTimestamp = 0;
    this.unreadCount = 0;
  }

  /** 未読があって、印を出すか */
  hasAttention() {
    return this.unreadCount > 0;
  }

  /** チャットのメッセージが変わったとき（chat-panel.js から） */
  setMessages(messages) {
    this.messages = Array.isArray(messages) ? messages : [];
    this.recount();
  }

  /** チャットを触った（押した・フォーカスした）とき、未読があれば読んだことにする */
  handleInteraction() {
    if (this.hasAttention()) this.acknowledge();
  }

  /** いちばん新しいメッセージまで読んだことにし、変わっていれば RTDB に残す */
  acknowledge() {
    const latest = this.messages.length > 0 ? this.messages[this.messages.length - 1] : null;
    const latestId = typeof latest?.id === "string" ? latest.id : "";
    const changed = latestId !== "" && latestId !== this.lastReadId;
    this.lastReadId = latestId;
    this.lastReadTimestamp = latestId && Number.isFinite(latest?.timestamp) ? latest.timestamp : 0;
    this.recount();
    if (changed) {
      this.persist().catch((error) => logError("Failed to record chat read marker", error));
    }
  }

  recount() {
    const chat = this.app.chat;
    this.unreadCount = this.app.currentUser
      ? countUnreadMessages(this.messages, {
          lastReadId: this.lastReadId,
          lastReadTimestamp: this.lastReadTimestamp,
          isOwn: (message) => Boolean(chat?.isMessageFromCurrentUser?.(message))
        })
      : 0;
    this.app.uiRenderer.refreshChatIndicators();
  }

  /** ログインした人の、読んだ位置の購読を始めます（null ならやめて空にする） */
  startListener(user) {
    this.stopListener();
    if (!user?.uid) {
      this.lastReadId = "";
      this.lastReadTimestamp = 0;
      this.recount();
      return;
    }
    const readRef = this.readRef(user.uid);
    if (!readRef) return;
    this.unsubscribe = onValue(
      readRef,
      (snapshot) => {
        const value = snapshot.val();
        this.lastReadId = typeof value?.lastReadMessageId === "string" ? value.lastReadMessageId : "";
        const timestamp = Number(value?.lastReadMessageTimestamp);
        this.lastReadTimestamp = Number.isFinite(timestamp) ? timestamp : 0;
        this.recount();
      },
      (error) => logError("Failed to observe chat read marker", error)
    );
  }

  stopListener() {
    if (typeof this.unsubscribe === "function") {
      try {
        this.unsubscribe();
      } catch (error) {
        logError("Failed to dispose chat read listener", error);
      }
    }
    this.unsubscribe = null;
  }

  readRef(uid) {
    if (!uid) return null;
    try {
      return ref(database, operatorChatReadPath(uid));
    } catch (error) {
      logError("Failed to build chat read ref", error);
      return null;
    }
  }

  async persist() {
    const uid = this.app.currentUser?.uid;
    const readRef = uid ? this.readRef(uid) : null;
    if (!readRef || !this.lastReadId) return;
    const payload = { lastReadMessageId: this.lastReadId, updatedAt: serverTimestamp() };
    if (this.lastReadTimestamp > 0) payload.lastReadMessageTimestamp = this.lastReadTimestamp;
    await set(readRef, payload);
  }
}
