// chat-state.js: オペレーターチャット（ChatPanel.vue）の状態です。
// 送受信・既読は scripts/events/panels/chat-panel.js（EventChat）が行い、ここに中身を入れます。
// 日付の見出しの入れ方・接続の表示・引用の抜き出し・送信できるか・未読の数は、下の関数で決める（Vue も DOM も使わない）。
import { reactive, inject } from "vue";

export const CHAT_KEY = Symbol("chat-actions");

export const REPLY_PREVIEW_LIMIT = 180;

const STATUS_LABELS = {
  connecting: "接続中…",
  online: "オンライン",
  error: "エラー",
  disabled: "未接続"
};

/** 接続の状態の表示 */
export function chatStatusLabel(status) {
  return STATUS_LABELS[status] || STATUS_LABELS.disabled;
}

function formatTime(date) {
  try {
    return new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit" }).format(date);
  } catch {
    return date.toLocaleTimeString();
  }
}

function formatDate(date) {
  try {
    return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * まだ読んでいないメッセージの数（自分のメッセージは数えない）。
 * 最後に読んだメッセージが一覧にあれば、それより後ろを数える。
 * 無ければ（古くて一覧から外れたなど）、読んだときの時刻より新しいものを数える。
 * @param {Array<{id?:string, timestamp?:number}>} messages
 * @param {{ lastReadId?: string, lastReadTimestamp?: number, isOwn?: (message: object) => boolean }} read
 */
export function countUnreadMessages(messages, { lastReadId = "", lastReadTimestamp = 0, isOwn = () => false } = {}) {
  const list = Array.isArray(messages) ? messages : [];
  const readIndex = lastReadId ? list.findIndex((message) => message?.id === lastReadId) : -1;
  const readAt = readIndex < 0 && Number.isFinite(lastReadTimestamp) ? lastReadTimestamp : 0;
  return list.slice(readIndex + 1).filter((message) => {
    if (!message) return false;
    if (readAt > 0) {
      const timestamp = Number.isFinite(message.timestamp) ? message.timestamp : 0;
      if (timestamp > 0 && timestamp <= readAt) return false;
    }
    return !isOwn(message);
  }).length;
}

/**
 * メッセージを、日付が変わるところに見出しを挟んだ並びにします。
 * @param {Array<{id:string, uid:string, displayName:string, email:string, message:string, timestamp:number, replyTo:?{id:string, author:string, message:string}}>} messages
 * @param {string} currentUid 自分の uid（自分のメッセージは右に寄せる）
 */
export function buildChatItems(messages, currentUid = "") {
  const items = [];
  let lastKey = "";
  for (const message of Array.isArray(messages) ? messages : []) {
    const hasTime = Number.isFinite(message.timestamp) && message.timestamp > 0;
    const date = hasTime ? new Date(message.timestamp) : null;
    if (date) {
      const key = dateKey(date);
      if (key !== lastKey) {
        items.push({ kind: "date", key: `date-${key}`, dateTime: date.toISOString(), label: formatDate(date) });
        lastKey = key;
      }
    }
    items.push({
      kind: "message",
      key: message.id,
      id: message.id,
      self: Boolean(currentUid) && message.uid === currentUid,
      author: message.displayName || message.email || "不明なユーザー",
      body: message.message,
      quote: message.replyTo && message.replyTo.message
        ? { id: message.replyTo.id || "", author: (message.replyTo.author || "").trim(), text: message.replyTo.message }
        : null,
      dateTime: date ? date.toISOString() : "",
      time: date ? formatTime(date) : "送信中…"
    });
  }
  return items;
}

/** 入力欄の上に出す、引用の抜き出し（長ければ省く） */
export function replyExcerpt(text) {
  const normalized = typeof text === "string" ? text.trim() : "";
  if (normalized.length <= REPLY_PREVIEW_LIMIT) return normalized;
  return `${normalized.slice(0, REPLY_PREVIEW_LIMIT).trimEnd()}…`;
}

/** 送信ボタンを押せるか */
export function canSendChat({ enabled, sending, draft }) {
  return Boolean(enabled) && !sending && String(draft || "").trim().length > 0;
}

/** 新着の数の表示（100件からは 99+） */
export function countLabel(count) {
  return count > 99 ? "99+" : String(count);
}

export const chatState = reactive({
  /** 接続の状態：disabled・connecting・online・error */
  status: "disabled",
  /** ログインしていて、送れるか */
  enabled: false,
  /** 自分の uid */
  currentUid: "",
  messages: [],
  draft: "",
  sending: false,
  error: "",
  /** 引用して返す相手（無ければ null） */
  replyTarget: null,
  /** 下までスクロールしていない間に届いた数（「新着メッセージ」のボタン） */
  scrollUnread: 0,
  /** 見出しの「新着」（まだ読んでいない、ほかの人のメッセージ） */
  attention: 0,
  /** 右クリックのメニュー */
  menu: { open: false, messageId: "", x: 0, y: 0 }
});

/** @returns {{
 *   submit: () => void,
 *   cancelReply: () => void,
 *   scrollToLatest: () => void,
 *   onScroll: () => void,
 *   reply: (id: string) => void,
 *   copy: (id: string) => void,
 *   cancelMessage: (id: string) => void
 * }} */
export function useChatActions() {
  return inject(CHAT_KEY);
}
