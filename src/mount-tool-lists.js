// mount-tool-lists.js: ルビ辞書と Pick Up Question の一覧（Vue）を OperatorApp に結び付けてマウントします。
import { createApp } from "vue";
import DictionaryList from "./components/operator/DictionaryList.vue";
import DictionaryActionBar from "./components/operator/DictionaryActionBar.vue";
import PickupList from "./components/operator/PickupList.vue";
import PickupActionBar from "./components/operator/PickupActionBar.vue";
import DictionaryDialogs from "./components/operator/DictionaryDialogs.vue";
import PickupFilters from "./components/operator/PickupFilters.vue";
import PickupDialogs from "./components/operator/PickupDialogs.vue";
import PickupAddDialog from "./components/operator/PickupAddDialog.vue";
import { TOOL_LISTS_KEY } from "./operator/tool-lists-state.js";
import { DICTIONARY_DIALOGS_KEY } from "./operator/dictionary-state.js";
import { PICKUP_KEY } from "./operator/pickup-state.js";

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
  const dictionaryDialogs = {
    submitAdd: () => void app.addTerm(),
    closeAdd: () => app.closeDictionaryAddDialog(),
    submitEdit: () => void app.handleDictionaryEditSubmit(),
    closeEdit: () => app.closeDictionaryEditDialog(),
    answerConfirm: (accepted) => app.answerDictionaryConfirm(accepted)
  };
  const pickup = {
    setFilter: (value) => app.setPickupFilter(value),
    submitAdd: () => void app.handlePickupFormSubmit(),
    closeAdd: () => app.closePickupAddDialog(),
    submitEdit: () => void app.handlePickupEditSubmit(),
    closeEdit: () => app.closePickupEditDialog(),
    acceptDelete: () => void app.handlePickupDelete(),
    closeConfirm: () => app.closePickupConfirmDialog()
  };
  const mounts = [
    ["op-dictionary-list-root", DictionaryList],
    ["op-dictionary-action-root", DictionaryActionBar],
    ["op-pickup-list-root", PickupList],
    ["op-pickup-action-root", PickupActionBar],
    ["op-dictionary-dialogs-root", DictionaryDialogs],
    ["op-pickup-filters-root", PickupFilters],
    ["op-pickup-dialogs-root", PickupDialogs],
    ["op-pickup-add-dialog-root", PickupAddDialog]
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
      vueApp.provide(DICTIONARY_DIALOGS_KEY, dictionaryDialogs);
      vueApp.provide(PICKUP_KEY, pickup);
      vueApp.mount(container);
      return vueApp;
    })
    .filter(Boolean);
}
