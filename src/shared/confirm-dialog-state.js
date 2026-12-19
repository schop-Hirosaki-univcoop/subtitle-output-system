// confirm-dialog-state.js: 確認のダイアログ（ConfirmDialogContent.vue）の中身です。events とオペレーターの画面がそれぞれ1つずつ持ちます。
// 開閉・フォーカス・キー操作は、それぞれの app（events の openDialog・closeDialog、オペレーターの openConfirmDialog・finishConfirm）が行います。
import { reactive, inject } from "vue";

export const CONFIRM_DIALOG_KEY = Symbol("confirm-dialog");

const DEFAULTS = Object.freeze({
  title: "確認",
  description: "",
  confirmLabel: "実行する",
  cancelLabel: "キャンセル",
  tone: "danger"
});

export function createConfirmDialogState() {
  return reactive({ ...DEFAULTS });
}

/** 確認の中身を入れます（無い項目は決まった文にする）。tone は "danger"（赤）か、それ以外（青） */
export function applyConfirmOptions(state, { title, description, confirmLabel, cancelLabel, tone } = {}) {
  state.title = title || DEFAULTS.title;
  state.description = description || "";
  state.confirmLabel = confirmLabel || DEFAULTS.confirmLabel;
  state.cancelLabel = cancelLabel || DEFAULTS.cancelLabel;
  state.tone = tone === "danger" ? "danger" : "primary";
}

/** @returns {{ state: ReturnType<typeof createConfirmDialogState>, idPrefix: string, accept: () => void, cancel: () => void }} */
export function useConfirmDialog() {
  return inject(CONFIRM_DIALOG_KEY);
}
