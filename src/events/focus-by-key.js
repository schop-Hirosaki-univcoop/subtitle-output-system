// focus-by-key.js: 足したばかりの入力欄に、描かれたあとで移ります（data-focus-key で探す）。
import { nextTick } from "vue";

export function focusByKey(key) {
  void nextTick(() => {
    const element = document.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);
    if (element instanceof HTMLElement) element.focus();
  });
}
