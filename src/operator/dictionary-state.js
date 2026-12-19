// dictionary-state.js: ルビ辞書のパネルの、読み込み中の表示とダイアログ（追加・編集・削除の確認）の状態です。
// 一覧の状態は tool-lists-state.js。中身は scripts/operator/panels/dictionary-panel.js が入れる。
import { reactive, inject } from "vue";

export const DICTIONARY_DIALOGS_KEY = Symbol("dictionary-dialogs-actions");

export const DICTIONARY_LOADER_STEPS = [
  { label: "初期化", message: "辞書パネルを初期化しています…" },
  { label: "データ取得", message: "辞書データを取得しています…" },
  { label: "更新待機", message: "リアルタイム更新を待機しています…" },
  { label: "描画", message: "辞書一覧を描画しています…" },
  { label: "完了", message: "準備が整いました！" }
];

export const dictionaryState = reactive({
  loader: { visible: false, step: 0 },
  add: { open: false, term: "", ruby: "" },
  edit: { open: false, term: "", ruby: "", submitting: false },
  confirm: { open: false, title: "確認", message: "", confirmLabel: "削除する", cancelLabel: "キャンセル" }
});

/** @returns {{
 *   submitAdd: () => void, closeAdd: () => void,
 *   submitEdit: () => void, closeEdit: () => void,
 *   answerConfirm: (accepted: boolean) => void
 * }} */
export function useDictionaryDialogsActions() {
  return inject(DICTIONARY_DIALOGS_KEY);
}
