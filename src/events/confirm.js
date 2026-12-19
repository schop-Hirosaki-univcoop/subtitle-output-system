// confirm.js: events の画面の確認のダイアログ（ConfirmDialogContent.vue）です。confirmDialog(options) で開き、答えを返す。
// 開いたまま次の確認を出したら、前のものはキャンセルにする。
import { createConfirmDialogState, applyConfirmOptions } from "../shared/confirm-dialog-state.js";
import { openDialog, closeDialog } from "./dialog-state.js";

export const CONFIRM_DIALOG_ID = "flow-confirm-dialog";
export const confirmState = createConfirmDialogState();

let resolver = null;

/** 答えて閉じる（true：実行する、false：キャンセル） */
export function resolveConfirm(result) {
  const resolve = resolver;
  resolver = null;
  closeDialog(CONFIRM_DIALOG_ID);
  resolve?.(Boolean(result));
}

/**
 * 確認を出します。
 * @param {{ title?: string, description?: string, confirmLabel?: string, cancelLabel?: string, tone?: "danger" | "primary" }} options
 * @returns {Promise<boolean>}
 */
export function confirmDialog({ title = "確認", description = "", confirmLabel = "実行する", cancelLabel = "キャンセル", tone = "danger" } = {}) {
  if (resolver) resolveConfirm(false);
  applyConfirmOptions(confirmState, { title, description, confirmLabel, cancelLabel, tone });
  openDialog(CONFIRM_DIALOG_ID);
  return new Promise((resolve) => {
    resolver = resolve;
  });
}

/** ConfirmDialogContent.vue に渡すもの */
export const confirmDialogBinding = {
  state: confirmState,
  idPrefix: "flow",
  accept: () => resolveConfirm(true),
  cancel: () => resolveConfirm(false)
};
