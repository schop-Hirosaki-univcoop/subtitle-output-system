// chat.js: オペレーターチャット（ChatPanel.vue）の送受信・既読・引用です。状態は chat-state.js。
// - 管理者の確認が済んだら（authState.ready）、メッセージとその人の既読の位置を購読する（B17）
// - 未読の数は、メッセージと既読の位置から求める（chatUnreadCount）。チャットを触ったら読んだことにする
import { computed, effectScope, nextTick, onScopeDispose, shallowRef, watch } from "vue";
import { authState } from "./auth-state.js";
import { chatState, countUnreadMessages, buildReplyTarget } from "./chat-state.js";
import {
  watchChatMessages,
  sendChatMessage,
  deleteChatMessage,
  watchChatReadMarker,
  saveChatReadMarker
} from "../services/operator-chat.js";

const SCROLL_THRESHOLD = 48;

/** その人が、どこまで読んだか */
const readMarker = shallowRef({ lastReadId: "", lastReadTimestamp: 0 });
let autoScroll = true;

const scroller = () => document.getElementById("flow-chat-scroll");
const input = () => document.getElementById("flow-chat-input");

/** まだ読んでいないメッセージの数（自分のメッセージは数えない） */
export const chatUnreadCount = computed(() => {
  const uid = authState.user?.uid;
  if (!uid) return 0;
  return countUnreadMessages(chatState.messages, { ...readMarker.value, isOwn: (message) => message?.uid === uid });
});

/** いちばん新しいメッセージまで読んだことにし、変わっていれば残す */
export function acknowledgeChat() {
  const messages = chatState.messages;
  const latest = messages.length ? messages[messages.length - 1] : null;
  const lastReadId = typeof latest?.id === "string" ? latest.id : "";
  if (!lastReadId || lastReadId === readMarker.value.lastReadId) return;
  const next = { lastReadId, lastReadTimestamp: Number.isFinite(latest?.timestamp) ? latest.timestamp : 0 };
  readMarker.value = next;
  const uid = authState.user?.uid;
  if (uid) saveChatReadMarker(uid, next).catch((error) => console.error("チャットの既読を残せませんでした", error));
}

/** チャットを触った（押した・フォーカスした）とき、未読があれば読んだことにする */
export function handleChatInteraction() {
  if (chatUnreadCount.value > 0) acknowledgeChat();
}

/** いちばん下（新しいメッセージ）へ。focusInput なら入力欄にフォーカスを入れる */
export function scrollChatToLatest(focusInput = false) {
  autoScroll = true;
  void nextTick(() => {
    const element = scroller();
    if (element) element.scrollTop = element.scrollHeight;
    chatState.scrollUnread = 0;
    const field = input();
    if (focusInput && field && !field.disabled) field.focus();
  });
}

/** 新しいメッセージを、下まで見ているときだけ追いかける */
export function isChatFollowingLatest() {
  return autoScroll;
}

function handleScroll() {
  const element = scroller();
  if (!element) return;
  autoScroll = element.scrollHeight - element.scrollTop - element.clientHeight <= SCROLL_THRESHOLD;
  if (autoScroll) chatState.scrollUnread = 0;
}

function setMessages(messages) {
  const previous = chatState.messages.length;
  chatState.messages = messages;
  if (!messages.length) chatState.scrollUnread = 0;
  if (messages.length > previous && !autoScroll) chatState.scrollUnread += messages.length - previous;
  if (autoScroll) scrollChatToLatest(false);
}

async function submit() {
  const user = authState.user;
  const text = (chatState.draft || "").trim();
  if (chatState.sending || !text || !user) return;
  chatState.sending = true;
  chatState.error = "";
  try {
    const target = chatState.replyTarget;
    const replyTo = target?.id && target.message?.trim() ? { id: target.id, author: target.author || "", message: target.message.trim() } : null;
    await sendChatMessage(user, text, replyTo);
    chatState.draft = "";
    chatState.replyTarget = null;
    scrollChatToLatest(false);
  } catch (error) {
    console.error("チャットのメッセージを送れませんでした", error);
    chatState.error = "メッセージの送信に失敗しました。もう一度お試しください。";
  } finally {
    chatState.sending = false;
  }
}

const findMessage = (id) => chatState.messages.find((item) => item && item.id === id) || null;

function reply(id) {
  const target = chatState.enabled ? buildReplyTarget(findMessage(id)) : null;
  if (!target) return;
  chatState.replyTarget = target;
  void nextTick(() => {
    const field = input();
    if (!field || field.disabled) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
}

async function copy(id) {
  const text = findMessage(id)?.message || "";
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    console.warn("コピーできませんでした", error);
    chatState.error = "コピーできませんでした。";
  }
}

async function cancelMessage(id) {
  const message = findMessage(id);
  const user = authState.user;
  if (!message || !user || !message.uid || user.uid !== message.uid) return;
  try {
    await deleteChatMessage(message.id);
  } catch (error) {
    console.error("チャットのメッセージを取り消せませんでした", error);
    chatState.error = "メッセージの削除に失敗しました。権限を確認してください。";
  }
}

/** ChatPanel.vue に渡す操作 */
export const chatActions = {
  submit: () => void submit(),
  cancelReply: () => {
    chatState.replyTarget = null;
  },
  scrollToLatest: () => scrollChatToLatest(true),
  onScroll: handleScroll,
  reply,
  copy: (id) => void copy(id),
  cancelMessage: (id) => void cancelMessage(id)
};

/** 見張りを始めます（EventsApp.vue が1回だけ呼ぶ）。止める関数を返す */
export function initChat() {
  const scope = effectScope(true);
  scope.run(() => {
    let stops = [];
    const stopAll = () => {
      stops.forEach((stop) => stop());
      stops = [];
    };
    watch(
      () => (authState.ready ? authState.user : null),
      (user) => {
        stopAll();
        chatState.currentUid = user?.uid || "";
        readMarker.value = { lastReadId: "", lastReadTimestamp: 0 };
        if (!user) {
          setMessages([]);
          Object.assign(chatState, { status: "disabled", enabled: false, draft: "", replyTarget: null, error: "", scrollUnread: 0 });
          autoScroll = true;
          return;
        }
        chatState.enabled = true;
        chatState.status = "connecting";
        stops = [
          watchChatMessages(
            (messages) => {
              chatState.status = "online";
              setMessages(messages);
            },
            (error) => {
              console.error("チャットを購読できませんでした", error);
              chatState.status = "error";
              chatState.error = "チャットの読み込みに失敗しました。権限を確認してください。";
            }
          ),
          watchChatReadMarker(user.uid, (read) => {
            readMarker.value = read;
          })
        ];
      },
      { immediate: true }
    );
    // チャットの見出しの「新着」
    watch(chatUnreadCount, (count) => {
      chatState.attention = count;
    }, { immediate: true });
    onScopeDispose(stopAll);
  });
  return () => scope.stop();
}
