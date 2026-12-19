// dialog-keys.js: パネルの中に重ねるダイアログ（modal--inline）を、キーで閉じます。
// Esc はいつでも閉じる。allowN なら N でも閉じる（Esc はフルスクリーンの解除にも使うので）。ただし入力欄にいるときの N は文字の入力。

/**
 * @param {KeyboardEvent} event
 * @param {() => void} close
 * @param {boolean} allowN
 */
export function closeOnDialogKey(event, close, allowN) {
  if (event.key === "Escape") {
    event.preventDefault();
    close();
    return;
  }
  if (!allowN) return;
  const active = document.activeElement;
  const typing = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
  if (typing) return;
  if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    close();
  }
}
