// mount-logs.js: 操作ログのパネルの中身（Vue）を、<section id="op-logs-panel"> の中にマウントします。
// 枠は、パネルの切り替えが hidden で開閉するので残す。
import { createApp } from "vue";
import LogsPanel from "./components/operator/LogsPanel.vue";
import { LOGS_KEY } from "./operator/logs-state.js";

/**
 * @param {import('../scripts/operator/app.js').OperatorApp} app
 * @param {Document} doc
 */
export function mountLogs(app, doc = document) {
  const container = doc.getElementById("op-logs-panel");
  if (!container) {
    console.warn("[Vue] 操作ログのマウント先（#op-logs-panel）が見つかりません");
    return null;
  }
  const vueApp = createApp(LogsPanel);
  vueApp.provide(LOGS_KEY, {
    refresh: () => void app.fetchLogs(),
    search: (text) => app.scheduleRenderLogs(text)
  });
  vueApp.mount(container);
  return vueApp;
}
