// mount.js: オペレーター画面の Vue の部品を、OperatorApp に結び付けてマウントします。
// どの部品をどこに置き、どの操作を渡すかをここにまとめる。マウントの手順は src/mount.js。
import QuestionList from "../components/QuestionList.vue";
import DictionaryList from "../components/operator/DictionaryList.vue";
import DictionaryActionBar from "../components/operator/DictionaryActionBar.vue";
import DictionaryDialogs from "../components/operator/DictionaryDialogs.vue";
import PickupList from "../components/operator/PickupList.vue";
import PickupActionBar from "../components/operator/PickupActionBar.vue";
import PickupFilters from "../components/operator/PickupFilters.vue";
import PickupDialogs from "../components/operator/PickupDialogs.vue";
import PickupAddDialog from "../components/operator/PickupAddDialog.vue";
import TelopBand from "../components/operator/TelopBand.vue";
import TelopActionBar from "../components/operator/TelopActionBar.vue";
import TelopSelectAll from "../components/operator/TelopSelectAll.vue";
import SideTelopPanel from "../components/operator/SideTelopPanel.vue";
import SideTelopDialog from "../components/operator/SideTelopDialog.vue";
import LogsPanel from "../components/operator/LogsPanel.vue";
import ChannelBanner from "../components/operator/ChannelBanner.vue";
import ToastStack from "../components/operator/ToastStack.vue";
import { mountAt, mountAll, mountConfirmDialog } from "../mount.js";
import { QUESTION_LIST_KEY } from "./question-list-state.js";
import { createQuestionListController } from "./question-list-controller.js";
import { TOOL_LISTS_KEY } from "./tool-lists-state.js";
import { DICTIONARY_DIALOGS_KEY } from "./dictionary-state.js";
import { PICKUP_KEY } from "./pickup-state.js";
import { TELOP_CONTROLS_KEY } from "./telop-controls-state.js";
import { SIDE_TELOP_KEY } from "./side-telop-state.js";
import { LOGS_KEY } from "./logs-state.js";
import { CHANNEL_BANNER_KEY } from "./channel-banner-state.js";
import { resolveNormalScheduleKey, loadingUids, loadingUidStates } from "../../scripts/operator/questions.js";

/**
 * オペレーター画面の部品をすべてマウントします。OperatorApp の生成直後に呼ぶ（質問の一覧を取りこぼさないため）。
 * @param {import('../../scripts/operator/app.js').OperatorApp} app
 * @param {Document} doc
 * @returns {import('vue').App[]}
 */
export function mountOperatorUi(app, doc = document) {
  return [
    mountQuestionList(app, doc),
    ...mountToolLists(app, doc),
    ...mountTelopControls(app, doc),
    ...mountSideTelop(app, doc),
    // 操作ログ（枠の <section id="op-logs-panel"> は、パネルの切り替えが hidden で開閉するので残す）
    mountAt(doc, "op-logs-panel", LogsPanel, [
      [LOGS_KEY, { refresh: () => void app.fetchLogs(), search: (text) => app.scheduleRenderLogs(text) }]
    ]),
    // バナー。利用者が明示的に押した「固定」は、表示中の割り当てを前提に引き継ぐ
    mountAt(doc, "op-channel-banner-root", ChannelBanner, [
      [CHANNEL_BANNER_KEY, { lock: () => app.lockDisplayToCurrentSchedule({ takeover: true }) }]
    ]),
    // 確認のダイアログの中身（開閉は app.openConfirmDialog・finishConfirm）
    mountConfirmDialog(doc, {
      idPrefix: "op",
      state: app.confirmDialogState,
      accept: () => app.finishConfirm(true),
      cancel: () => app.finishConfirm(false)
    }),
    mountAt(doc, "op-toast-root", ToastStack)
  ].filter(Boolean);
}

/** 質問の一覧。OperatorApp の state と結び付ける（question-list-controller.js） */
function mountQuestionList(app, doc) {
  const container = app.dom?.cardsContainer;
  if (!container?.id) {
    console.warn("[Vue] 質問一覧のマウント先が見つかりません");
    return null;
  }
  const controller = createQuestionListController(app, {
    resolveNormalScheduleKey,
    loading: { uids: loadingUids, states: loadingUidStates }
  });
  const vueApp = mountAt(doc, container.id, QuestionList, [
    [QUESTION_LIST_KEY, { select: (uid) => controller.select(uid), check: (uid, checked) => controller.check(uid, checked) }]
  ]);
  if (vueApp) controller.start();
  return vueApp;
}

/** ルビ辞書と Pick Up Question の一覧・操作のバー・ダイアログ */
function mountToolLists(app, doc) {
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
  return mountAll(
    doc,
    [
      ["op-dictionary-list-root", DictionaryList],
      ["op-dictionary-action-root", DictionaryActionBar],
      ["op-pickup-list-root", PickupList],
      ["op-pickup-action-root", PickupActionBar],
      ["op-dictionary-dialogs-root", DictionaryDialogs],
      ["op-pickup-filters-root", PickupFilters],
      ["op-pickup-dialogs-root", PickupDialogs],
      ["op-pickup-add-dialog-root", PickupAddDialog]
    ],
    [
      [TOOL_LISTS_KEY, actions],
      [DICTIONARY_DIALOGS_KEY, dictionaryDialogs],
      [PICKUP_KEY, pickup]
    ]
  );
}

/** テロップ操作パネルの帯・操作のバー・全選択 */
function mountTelopControls(app, doc) {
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
  return mountAll(
    doc,
    [
      ["op-telop-band-root", TelopBand],
      ["op-telop-actions-root", TelopActionBar],
      ["op-telop-select-all-root", TelopSelectAll]
    ],
    [[TELOP_CONTROLS_KEY, actions]]
  );
}

/** 右サイドテロップの欄と、追加・編集のダイアログ */
function mountSideTelop(app, doc) {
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
  return mountAll(
    doc,
    [
      ["side-telop-root", SideTelopPanel],
      ["side-telop-dialog-root", SideTelopDialog]
    ],
    [[SIDE_TELOP_KEY, actions]]
  );
}
