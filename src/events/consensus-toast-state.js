// consensus-toast-state.js: 「テロップ操作は○○で進行します」の知らせ（ScheduleConsensusToast.vue）の中身です。
// 出し入れ（hidden と .is-visible、時間）は scripts/events/managers/ui-renderer.js が行い、ここに中身を入れます。
import { reactive } from "vue";

export const consensusToastState = reactive({
  label: "",
  range: "",
  byline: ""
});

/** 見出しの文 */
export function consensusToastTitle(label) {
  const text = String(label ?? "").trim();
  return text ? `テロップ操作は「${text}」で進行します` : "テロップ操作の日程が確定しました";
}

export function setConsensusToast({ label = "", range = "", byline = "" } = {}) {
  consensusToastState.label = String(label ?? "").trim();
  consensusToastState.range = String(range ?? "").trim();
  consensusToastState.byline = String(byline ?? "").trim();
}
