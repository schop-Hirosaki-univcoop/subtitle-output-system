// mount-tool-lists.js: ルビ辞書と Pick Up Question の一覧（Vue）を OperatorApp に結び付けてマウントします。
import { createApp } from "vue";
import DictionaryList from "./components/operator/DictionaryList.vue";
import DictionaryActionBar from "./components/operator/DictionaryActionBar.vue";
import PickupList from "./components/operator/PickupList.vue";
import PickupActionBar from "./components/operator/PickupActionBar.vue";
import { TOOL_LISTS_KEY } from "./operator/tool-lists-state.js";

/**
 * @param {import('../scripts/operator/app.js').OperatorApp} app
 * @param {Document} doc
 */
export function mountToolLists(app, doc = document) {
  const actions = {
    dictionary: {
      select: (id) => app.selectDictionaryEntry(id),
      toggle: (id, checked) => app.toggleDictionaryEntry(id, checked),
      toggleAll: (checked) => app.toggleAllDictionaryEntries(checked),
      edit: (id) => app.handleDictionaryEdit(id),
      remove: () => void app.handleDictionaryDelete(),
      removeSelection: () => void app.handleDictionaryBatchDelete(),
      enable: () => void app.handleDictionaryEnable(),
      disable: () => void app.handleDictionaryDisable()
    },
    pickup: {
      select: (id) => app.selectPickupEntry(id),
      edit: (id) => app.handlePickupActionEdit(id),
      remove: (id) => app.handlePickupActionDelete(id)
    }
  };
  const mounts = [
    ["op-dictionary-list-root", DictionaryList],
    ["op-dictionary-action-root", DictionaryActionBar],
    ["op-pickup-list-root", PickupList],
    ["op-pickup-action-root", PickupActionBar]
  ];
  return mounts
    .map(([id, component]) => {
      const container = doc.getElementById(id);
      if (!container) {
        console.warn(`[Vue] オペレーター画面の一覧のマウント先（#${id}）が見つかりません`);
        return null;
      }
      const vueApp = createApp(component);
      vueApp.provide(TOOL_LISTS_KEY, actions);
      vueApp.mount(container);
      return vueApp;
    })
    .filter(Boolean);
}
