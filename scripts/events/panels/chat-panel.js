// chat-panel.js: オペレーターチャットの送受信です。画面（src/components/events/ChatPanel.vue）は、src/events/chat-state.js の状態から描かれます。
import { nextTick } from "vue";
import {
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
} from "../../operator/firebase.js";
import { chatState } from "../../../src/events/chat-state.js";

const MESSAGE_LIMIT = 200;
const SCROLL_THRESHOLD = 48;
const REPLY_PAYLOAD_LIMIT = 300;

/**
 * Realtime Database から受け取ったメッセージを描画用に正規化します。
 * 空白のみのメッセージは除外し、replyToの構造を安全に整えます。
 * @param {string} id
 * @param {unknown} value
 * @returns {object|null} 正常化されたメッセージ。null の場合は描画対象外です。
 */
function normalizeMessage(id, value) {
  if (!value || typeof value !== "object") {
    return null;
  }
  const messageText = typeof value.message === "string" ? value.message : "";
  const trimmed = messageText.trim();
  if (!trimmed) {
    return null;
  }
  const timestamp = typeof value.timestamp === "number" ? value.timestamp : 0;
  let replyTo = null;
  if (value && typeof value === "object" && value.replyTo && typeof value.replyTo === "object") {
    const replyId = typeof value.replyTo.id === "string" ? value.replyTo.id.trim() : "";
    const replyAuthor = typeof value.replyTo.author === "string" ? value.replyTo.author.trim() : "";
    const replyMessageRaw = typeof value.replyTo.message === "string" ? value.replyTo.message : "";
    const replyMessage = replyMessageRaw.trim().slice(0, REPLY_PAYLOAD_LIMIT);
    if (replyId && replyMessage) {
      replyTo = {
        id: replyId,
        author: replyAuthor,
        message: replyMessage
      };
    }
  }
  return {
    id,
    uid: typeof value.uid === "string" ? value.uid : "",
    displayName: typeof value.displayName === "string" ? value.displayName : "",
    email: typeof value.email === "string" ? value.email : "",
    message: trimmed,
    timestamp,
    replyTo
  };
}

/**
 * 管理画面内のリアルタイムチャットの送受信・既読・引用を受け持ちます。
 * 画面は chatState から ChatPanel.vue が描きます。
 */
export class EventChat {
  constructor(app) {
    this.app = app;
    this.unsubscribe = null;
    this.autoScroll = true;
    this.lastMessageCount = 0;
  }

  init() {
    this.updateStatus("disabled");
    this.updateAvailability(false);
    this.renderMessages();
  }

  /** ChatPanel.vue のボタンや入力から呼ぶ操作 */
  get actions() {
    return {
      submit: () => void this.handleSubmit(),
      cancelReply: () => this.clearReplyTarget(),
      scrollToLatest: () => this.scrollToLatest(true),
      onScroll: () => this.handleScroll(),
      reply: (id) => this.performReply(this.findMessage(id)),
      copy: (id) => this.performCopy(this.findMessage(id)),
      cancelMessage: (id) => this.performCancel(this.findMessage(id))
    };
  }

  findMessage(id) {
    return chatState.messages.find((item) => item && item.id === id) || null;
  }

  handleAuthChange(user) {
    chatState.currentUid = user?.uid || "";
    if (!user) {
      this.stopListening();
      chatState.draft = "";
      chatState.scrollUnread = 0;
      this.autoScroll = true;
      this.updateAvailability(false);
      this.updateStatus("disabled");
      this.updateUnreadIndicator();
      return;
    }
    this.updateAvailability(true);
    this.startListening();
  }

  startListening() {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.updateStatus("connecting");
    const chatQuery = query(operatorChatMessagesRef, orderByChild("timestamp"), limitToLast(MESSAGE_LIMIT));
    this.unsubscribe = onValue(
      chatQuery,
      (snapshot) => {
        const value = snapshot.val() || {};
        const messages = Object.entries(value)
          .map(([id, entry]) => normalizeMessage(id, entry))
          .filter(Boolean)
          .sort((a, b) => {
            if (a.timestamp === b.timestamp) {
              return a.id.localeCompare(b.id);
            }
            return a.timestamp - b.timestamp;
          });
        this.updateStatus("online");
        this.renderMessages(messages);
      },
      (error) => {
        console.error("Failed to monitor operator chat:", error);
        this.updateStatus("error");
        this.showError("チャットの読み込みに失敗しました。権限を確認してください。");
      }
    );
  }

  stopListening() {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.lastMessageCount = 0;
    this.renderMessages([]);
  }

  updateStatus(state) {
    chatState.status = state;
  }

  updateAvailability(enabled) {
    chatState.enabled = Boolean(enabled);
    if (!enabled) {
      chatState.draft = "";
      this.clearReplyTarget();
      this.clearError();
    }
  }

  getScroller() {
    return this.app.dom?.chatScroll || null;
  }

  getInput() {
    return this.app.dom?.chatInput || null;
  }

  handleScroll() {
    const scroller = this.getScroller();
    if (!scroller) {
      return;
    }
    const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    const atBottom = remaining <= SCROLL_THRESHOLD;
    this.autoScroll = atBottom;
    if (atBottom) {
      chatState.scrollUnread = 0;
      this.updateUnreadIndicator();
    }
  }

  scrollToLatest(focusInput = false) {
    this.autoScroll = true;
    // 新しいメッセージが描かれてから、いちばん下へ
    void nextTick(() => {
      const scroller = this.getScroller();
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
      }
      chatState.scrollUnread = 0;
      this.updateUnreadIndicator();
      const input = this.getInput();
      if (focusInput && input && !input.disabled) {
        input.focus();
      }
    });
  }

  /**
   * 受け取ったメッセージを状態に入れ、新着の数と既読を合わせます。
   * @param {Array<object>} [messages] 省略すると、今のメッセージのまま数え直す
   */
  renderMessages(messages = chatState.messages) {
    const list = Array.isArray(messages) ? messages : [];
    chatState.messages = list;
    if (typeof this.app.handleChatMessagesChange === "function") {
      const latestMessage = list.length > 0 ? list[list.length - 1] : null;
      this.app.handleChatMessagesChange({
        messages: list,
        latestMessage,
        latestMessageId: latestMessage && typeof latestMessage.id === "string" ? latestMessage.id : ""
      });
    }
    if (list.length === 0) {
      chatState.scrollUnread = 0;
      this.updateUnreadIndicator();
    }
    const previousCount = this.lastMessageCount;
    if (list.length > previousCount) {
      const delta = list.length - previousCount;
      const externalCount = list.slice(-delta).reduce((total, entry) => {
        return total + (this.isMessageFromCurrentUser(entry) ? 0 : 1);
      }, 0);
      if (externalCount > 0 && typeof this.app.handleChatActivity === "function") {
        this.app.handleChatActivity({ delta, total: list.length, externalCount });
      }
      if (!this.autoScroll) {
        chatState.scrollUnread += delta;
        this.updateUnreadIndicator();
      }
    }
    if (this.autoScroll) {
      this.scrollToLatest(false);
    }
    this.lastMessageCount = list.length;
  }

  isMessageFromCurrentUser(message) {
    if (!message || typeof message !== "object") {
      return false;
    }
    const user = this.app.currentUser;
    if (!user || !user.uid) {
      return false;
    }
    return typeof message.uid === "string" && message.uid === user.uid;
  }

  async handleSubmit() {
    if (chatState.sending) {
      return;
    }
    const text = (chatState.draft || "").trim();
    if (!text || !this.app.currentUser) {
      return;
    }
    chatState.sending = true;
    this.clearError();
    try {
      const payload = {
        uid: this.app.currentUser.uid,
        displayName: this.app.currentUser.displayName || "",
        email: this.app.currentUser.email || "",
        message: text,
        timestamp: serverTimestamp()
      };
      const replyPayload = this.getReplyPayload();
      if (replyPayload) {
        payload.replyTo = replyPayload;
      }
      const newRef = push(operatorChatMessagesRef);
      await set(newRef, payload);
      chatState.draft = "";
      this.clearReplyTarget();
      this.scrollToLatest(false);
    } catch (error) {
      console.error("Failed to send chat message:", error);
      this.showError("メッセージの送信に失敗しました。もう一度お試しください。");
    } finally {
      chatState.sending = false;
    }
  }

  showError(message) {
    chatState.error = message;
  }

  clearError() {
    chatState.error = "";
  }

  performReply(message) {
    if (!message || !chatState.enabled) {
      return;
    }
    this.setReplyTarget(message);
  }

  async performCopy(message) {
    const text = message?.message || "";
    if (!text) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      console.warn("Navigator clipboard copy failed", error);
      this.showError("コピーできませんでした。");
    }
  }

  async performCancel(message) {
    const user = this.app.currentUser;
    if (!message || !user || !message.uid || user.uid !== message.uid) {
      return;
    }
    try {
      const messageRef = child(operatorChatMessagesRef, message.id);
      await remove(messageRef);
    } catch (error) {
      console.error("Failed to cancel chat message:", error);
      this.showError("メッセージの削除に失敗しました。権限を確認してください。");
    }
  }

  setReplyTarget(message) {
    const target = this.createReplyTarget(message);
    if (!target) {
      return;
    }
    chatState.replyTarget = target;
    this.focusComposer();
  }

  clearReplyTarget() {
    chatState.replyTarget = null;
  }

  focusComposer() {
    void nextTick(() => {
      const input = this.getInput();
      if (!input || input.disabled) {
        return;
      }
      input.focus();
      const caret = input.value.length;
      input.setSelectionRange(caret, caret);
    });
  }

  createReplyTarget(message) {
    if (!message || !message.id) {
      return null;
    }
    const baseText = typeof message.message === "string" ? message.message : "";
    const trimmed = baseText.trim().slice(0, REPLY_PAYLOAD_LIMIT);
    if (!trimmed) {
      return null;
    }
    const author = message.displayName || message.email || "不明なユーザー";
    return { id: message.id, author, message: trimmed };
  }

  getReplyPayload() {
    const target = chatState.replyTarget;
    if (!target || !target.id) {
      return null;
    }
    const message = typeof target.message === "string" ? target.message.trim() : "";
    if (!message) {
      return null;
    }
    return { id: target.id, author: target.author || "", message };
  }

  updateUnreadIndicator() {
    if (typeof this.app.handleChatUnreadCountChange === "function") {
      this.app.handleChatUnreadCountChange(chatState.scrollUnread || 0);
    }
  }

  dispose() {
    this.stopListening();
    this.clearReplyTarget();
  }
}
