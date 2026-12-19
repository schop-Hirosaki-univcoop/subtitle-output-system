// mount-side-telop.js: 右サイドテロップの欄と、追加・編集のダイアログ（Vue）を OperatorApp に結び付けてマウントします。
import { createApp } from "vue";
import SideTelopPanel from "./components/operator/SideTelopPanel.vue";
import SideTelopDialog from "./components/operator/SideTelopDialog.vue";
import { SIDE_TELOP_KEY } from "./operator/side-telop-state.js";

/**
 * @param {import('../scripts/operator/app.js').OperatorApp} app
 * @param {Document} doc
 */
export function mountSideTelop(app, doc = document) {
  const actions = {
    toggle: () => app.toggleSideTelopPanel(),
    select: (index) => app.selectSideTelop(index),
    activate: (index) => app.activateSideTelop(index),
    add: () => app.handleSideTelopAddRequest(),
    edit: () => app.handleSideTelopEditRequest(),
    remove: () => app.handleSideTelopDeleteRequest(),
    registerDialog: (element) => app.registerSideTelopDialog(element),
    submitDialog: () => app.handleSideTelopDialogSubmit(),
    closeDialog: () => app.closeSideTelopDialog()
  };
  const mounts = [
    ["side-telop-root", SideTelopPanel],
    ["side-telop-dialog-root", SideTelopDialog]
  ];
  return mounts
    .map(([id, component]) => {
      const container = doc.getElementById(id);
      if (!container) {
        console.warn(`[Vue] 右サイドテロップのマウント先（#${id}）が見つかりません`);
        return null;
      }
      const vueApp = createApp(component);
      vueApp.provide(SIDE_TELOP_KEY, actions);
      vueApp.mount(container);
      return vueApp;
    })
    .filter(Boolean);
}
