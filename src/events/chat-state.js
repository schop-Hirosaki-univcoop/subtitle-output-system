// chat-state.js: オペレーターチャット（ChatPanel.vue）の状態です。
// 送受信・既読は src/events/chat.js が行い、ここに中身を入れます。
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


const REPLY_PAYLOAD_LIMIT = 300;

/**
 * データベースから届いたメッセージ1件を、画面で使う形にします。空白だけのメッセージは null（出さない）。引用は形を確かめる。
 * @param {string} id
 * @param {unknown} value
 */
export function normalizeChatMessage(id, value) {
  if (!value || typeof value !== "object") return null;
  const text = typeof value.message === "string" ? value.message.trim() : "";
  if (!text) return null;
  let replyTo = null;
  if (value.replyTo && typeof value.replyTo === "object") {
    const replyId = typeof value.replyTo.id === "string" ? value.replyTo.id.trim() : "";
    const author = typeof value.replyTo.author === "string" ? value.replyTo.author.trim() : "";
    const message = typeof value.replyTo.message === "string" ? value.replyTo.message.trim().slice(0, REPLY_PAYLOAD_LIMIT) : "";
    if (replyId && message) replyTo = { id: replyId, author, message };
  }
  return {
    id,
    uid: typeof value.uid === "string" ? value.uid : "",
    displayName: typeof value.displayName === "string" ? value.displayName : "",
    email: typeof value.email === "string" ? value.email : "",
    message: text,
    timestamp: typeof value.timestamp === "number" ? value.timestamp : 0,
    replyTo
  };
}

/** 届いたメッセージ全体を、古い順（同じ時刻なら ID 順）の一覧にします */
export function normalizeChatMessages(raw) {
  return Object.entries(raw && typeof raw === "object" ? raw : {})
    .map(([id, value]) => normalizeChatMessage(id, value))
    .filter(Boolean)
    .sort((a, b) => (a.timestamp === b.timestamp ? a.id.localeCompare(b.id) : a.timestamp - b.timestamp));
}

/**
 * 引用するメッセージ（送るときの replyTo の形）。引用できなければ null
 * @param {{ id?: string, message?: string, displayName?: string, email?: string } | null} message
 */
export function buildReplyTarget(message) {
  if (!message?.id) return null;
  const text = typeof message.message === "string" ? message.message.trim().slice(0, REPLY_PAYLOAD_LIMIT) : "";
  if (!text) return null;
  return { id: message.id, author: message.displayName || message.email || "不明なユーザー", message: text };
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
