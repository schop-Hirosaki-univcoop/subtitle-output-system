// question-edit.js: 選んでいる質問の原稿を直すダイアログ（QuestionEditDialog.vue）の状態と動きです。
// 開閉は events の画面と同じ dialog-state.js（N・Esc で閉じる）。書き込みは src/services/question-edit.js。
import { reactive } from "vue";
import { operatorState } from "./operator-state.js";
import { showToast } from "./toast-state.js";
import { openDialog, closeDialog } from "../events/dialog-state.js";
import { gasApi } from "../services/gas-api.js";
import { saveQuestionText } from "../services/question-edit.js";

export const QUESTION_EDIT_DIALOG_ID = "op-edit-dialog";

export const questionEditState = reactive({
  /** 直す質問（開いたときに選んでいたもの） */
  uid: "",
  isPickup: false,
  original: "",
  /** 入力欄 */
  text: "",
  submitting: false
});

/** 「原稿修正」：選んでいる質問の原稿でダイアログを開く */
export function openQuestionEdit() {
  const selected = operatorState.selectedRowData;
  if (!selected) return;
  const original = String(selected.question || "");
  Object.assign(questionEditState, { uid: selected.uid, isPickup: Boolean(selected.isPickup), original, text: original, submitting: false });
  openDialog(QUESTION_EDIT_DIALOG_ID);
  // 入力欄にフォーカスが入ったあと（BaseDialog が次の描画で入れる）、カーソルを文の終わりに置く
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.getElementById("op-edit-textarea")?.setSelectionRange(original.length, original.length))
  );
}

export function closeQuestionEdit() {
  Object.assign(questionEditState, { uid: "", text: "", original: "", submitting: false });
  closeDialog(QUESTION_EDIT_DIALOG_ID);
}

/** 「更新」 */
export async function submitQuestionEdit() {
  const { uid, isPickup } = questionEditState;
  if (!uid || questionEditState.submitting) return;
  const text = questionEditState.text.trim();
  if (!text) {
    showToast("質問内容を入力してください。", "error");
    document.getElementById("op-edit-textarea")?.focus();
    return;
  }
  if (text === questionEditState.original.trim()) {
    closeQuestionEdit();
    return;
  }
  questionEditState.submitting = true;
  try {
    await saveQuestionText(uid, isPickup, text);
    // 以前は GAS の editQuestion も呼んでいたが、同じ内容を書き直すだけで、Pick Up Question では必ず失敗していたため呼ばない
    gasApi.logAction("EDIT", `UID: ${uid}`);
    showToast("質問を更新しました。", "success");
    closeQuestionEdit();
  } catch (error) {
    console.error("質問の原稿を更新できませんでした", error);
    questionEditState.submitting = false;
    showToast("通信エラー: " + error.message, "error");
  }
}
