// consensus-toast-state.js: 日程を合わせたときの「テロップ操作は○○で進行します」の知らせ（ScheduleConsensusToast.vue）です。3秒だけ出す。
// 現れる・消える動きは CSS（@starting-style と display の切り替え）が付ける。中身は、消える動きの間も残し、次に出すときに入れ替える。
import { reactive } from "vue";

const VISIBLE_MS = 3_000;

export const consensusToastState = reactive({
  visible: false,
  label: "",
  range: "",
  byline: ""
});

/** 見出しの文 */
export function consensusToastTitle(label) {
  const text = String(label ?? "").trim();
  return text ? `テロップ操作は「${text}」で進行します` : "テロップ操作の日程が確定しました";
}

let timer = 0;

export function showConsensusToast({ label = "", range = "", byline = "" } = {}) {
  consensusToastState.label = String(label ?? "").trim();
  consensusToastState.range = String(range ?? "").trim();
  consensusToastState.byline = String(byline ?? "").trim();
  consensusToastState.visible = true;
  clearTimeout(timer);
  timer = setTimeout(hideConsensusToast, VISIBLE_MS);
}

export function hideConsensusToast() {
  clearTimeout(timer);
  timer = 0;
  consensusToastState.visible = false;
}
