// mount-toasts.js: オペレーター画面の知らせ（トースト。Vue）を、#op-toast-root にマウントします。
import { createApp } from "vue";
import ToastStack from "./components/operator/ToastStack.vue";

/** @param {Document} doc */
export function mountToasts(doc = document) {
  const container = doc.getElementById("op-toast-root");
  if (!container) {
    console.warn("[Vue] 知らせのマウント先（#op-toast-root）が見つかりません");
    return null;
  }
  const vueApp = createApp(ToastStack);
  vueApp.mount(container);
  return vueApp;
}
