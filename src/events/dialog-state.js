// dialog-state.js: events の画面で、いま開いているダイアログ（1つだけ）の状態です。
// ダイアログの部品（BaseDialog.vue の managed）は、これを見て出し入れし、開いたときにフォーカスを入れ、閉じたら戻す。
import { shallowReactive } from "vue";

export const dialogState = shallowReactive({
  /** 開いているダイアログの id（無ければ ""） */
  activeId: ""
});

/** そのダイアログを開く（ほかに開いていれば、それは閉じたことになる） */
export function openDialog(id) {
  dialogState.activeId = String(id || "");
}

/** そのダイアログが開いていれば閉じる。id を渡さなければ、開いているものを閉じる */
export function closeDialog(id = "") {
  if (!id || dialogState.activeId === id) {
    dialogState.activeId = "";
  }
}

export function isDialogOpen(id) {
  return Boolean(id) && dialogState.activeId === id;
}
