// mount-telop-controls.js: テロップ操作パネルの帯・操作のバー・全選択（Vue）を OperatorApp に結び付けてマウントします。
import { createApp } from "vue";
import TelopBand from "./components/operator/TelopBand.vue";
import TelopActionBar from "./components/operator/TelopActionBar.vue";
import TelopSelectAll from "./components/operator/TelopSelectAll.vue";
import { TELOP_CONTROLS_KEY } from "./operator/telop-controls-state.js";

/**
 * @param {import('../scripts/operator/app.js').OperatorApp} app
 * @param {Document} doc
 */
export function mountTelopControls(app, doc = document) {
  const actions = {
    switchSubTab: (value) => app.switchSubTab(value),
    switchGenre: (value) => app.switchGenre(value),
    exportUnanswered: () => app.exportUnansweredCsv(),
    exportAnswered: () => app.exportAnsweredCsv(),
    display: () => void app.handleDisplay(),
    clear: () => void app.clearNowShowing(),
    unanswer: () => void app.handleUnanswer(),
    edit: () => app.handleEdit(),
    batchUnanswer: () => void app.handleBatchUnanswer(),
    selectAll: (checked) => app.handleSelectAll(checked)
  };
  const mounts = [
    ["op-telop-band-root", TelopBand],
    ["op-telop-actions-root", TelopActionBar],
    ["op-telop-select-all-root", TelopSelectAll]
  ];
  return mounts
    .map(([id, component]) => {
      const container = doc.getElementById(id);
      if (!container) {
        console.warn(`[Vue] テロップ操作パネルのマウント先（#${id}）が見つかりません`);
        return null;
      }
      const vueApp = createApp(component);
      vueApp.provide(TELOP_CONTROLS_KEY, actions);
      vueApp.mount(container);
      return vueApp;
    })
    .filter(Boolean);
}
