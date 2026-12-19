// mount-consensus-toast.js: 「テロップ操作は○○で進行します」の知らせの中身（Vue）を、#flow-schedule-consensus-toast にマウントします。
// 枠は ui-renderer.js が hidden と .is-visible で出し入れするので残す。
import { createApp } from "vue";
import ScheduleConsensusToast from "../components/events/ScheduleConsensusToast.vue";

/** @param {Document} doc */
export function mountConsensusToast(doc = document) {
  const container = doc.getElementById("flow-schedule-consensus-toast");
  if (!container) {
    console.warn("[Vue] 日程の確定の知らせのマウント先（#flow-schedule-consensus-toast）が見つかりません");
    return null;
  }
  const vueApp = createApp(ScheduleConsensusToast);
  vueApp.mount(container);
  return vueApp;
}
