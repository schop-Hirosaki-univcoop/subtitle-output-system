// loader-state.js: テロップ操作の読み込み中の表示（ログインの準備のあいだ）の状態です。EventsWorkspace.vue が出す。
import { reactive } from "vue";

export const telopLoader = reactive({
  visible: false,
  message: "初期化中…"
});

/** 出す（文を渡せば入れ替える） */
export function showTelopLoader(message) {
  telopLoader.visible = true;
  if (message) telopLoader.message = message;
  document.body?.setAttribute("aria-busy", "true");
}

/** 文を入れ替える */
export function updateTelopLoader(message) {
  if (message) telopLoader.message = message;
}

export function hideTelopLoader() {
  telopLoader.visible = false;
  document.body?.removeAttribute("aria-busy");
}
