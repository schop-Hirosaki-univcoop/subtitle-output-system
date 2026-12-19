// mount-confirm-dialog.js: 確認のダイアログの中身（Vue）を、外枠の中の .modal-panel（#{idPrefix}-confirm-dialog-root）にマウントします。
import { createApp } from "vue";
import ConfirmDialogContent from "./components/ConfirmDialogContent.vue";
import { CONFIRM_DIALOG_KEY } from "./shared/confirm-dialog-state.js";

/**
 * @param {{ idPrefix: "op" | "flow", state: object, accept: () => void, cancel: () => void }} options
 * @param {Document} doc
 */
export function mountConfirmDialog({ idPrefix, state, accept, cancel }, doc = document) {
  const id = `${idPrefix}-confirm-dialog-root`;
  const container = doc.getElementById(id);
  if (!container) {
    console.warn(`[Vue] 確認のダイアログのマウント先（#${id}）が見つかりません`);
    return null;
  }
  const vueApp = createApp(ConfirmDialogContent);
  vueApp.provide(CONFIRM_DIALOG_KEY, { state, idPrefix, accept, cancel });
  vueApp.mount(container);
  return vueApp;
}
