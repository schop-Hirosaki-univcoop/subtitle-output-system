// toast-state.js: オペレーター画面の知らせ（トースト。ToastStack.vue）の状態です。
// showToast で足し、ToastItem.vue が表示の時間・マウスを乗せている間の一時停止・消える動きを受け持つ。
import { reactive } from "vue";

export const TOAST_DEFAULT_DURATION = 4000;

export const toastState = reactive({
  /** @type {Array<{ id: number, message: string, type: "success" | "error", duration: number, leaving: boolean }>} */
  items: []
});

let nextId = 1;

/**
 * 知らせを出します。type は "error" のときだけ赤、それ以外は緑。
 * @param {string} message
 * @param {string} [type]
 * @param {{ duration?: number }} [options] 出しておく時間（ミリ秒）
 * @returns {{ dismiss: () => void }}
 */
export function showToast(message, type = "success", options = {}) {
  const text = String(message ?? "");
  if (!text) {
    return { dismiss() {} };
  }
  const duration = Number(options?.duration);
  const item = {
    id: nextId++,
    message: text,
    type: type === "error" ? "error" : "success",
    duration: Number.isFinite(duration) && duration > 0 ? duration : TOAST_DEFAULT_DURATION,
    leaving: false
  };
  toastState.items.push(item);
  return { dismiss: () => dismissToast(item.id) };
}

/** 知らせを消し始めます（消える動きのあとで removeToast される）。 */
export function dismissToast(id) {
  const item = toastState.items.find((entry) => entry.id === id);
  if (item) {
    item.leaving = true;
  }
}

/** 知らせを一覧から外します。 */
export function removeToast(id) {
  const index = toastState.items.findIndex((entry) => entry.id === id);
  if (index >= 0) {
    toastState.items.splice(index, 1);
  }
}
