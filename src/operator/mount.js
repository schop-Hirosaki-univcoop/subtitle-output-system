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
import * as Dictionary from "../../scripts/operator/panels/dictionary-panel.js";
import * as Logs from "../../scripts/operator/panels/logs-panel.js";
import * as Pickup from "../../scripts/operator/panels/pickup-panel.js";
import * as Questions from "../../scripts/operator/questions.js";
import * as SideTelop from "../../scripts/operator/panels/side-telop-panel.js";
import * as UIHelpers from "../../scripts/operator/ui-helpers.js";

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
      [LOGS_KEY, { refresh: () => void Logs.fetchLogs(app), search: (text) => Logs.scheduleRenderLogs(app, text) }]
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
    loading: { uids: loadingUids, states: loadingUidStates },
    // 選択・チェックが変わったら操作のバーを描き直す（チェックは Vue の Set で、代入の見張りでは気づけないため）
    refreshActionPanel: () => Questions.refreshActionPanel(app)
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
      select: (id) => Dictionary.selectDictionaryEntry(app, id),
      toggle: (id, checked) => Dictionary.toggleDictionaryEntry(app, id, checked),
      toggleAll: (checked) => Dictionary.toggleAllDictionaryEntries(app, checked),
      edit: (id) => Dictionary.handleDictionaryEdit(app, id),
      remove: () => void Dictionary.handleDictionaryDelete(app),
      removeSelection: () => void Dictionary.handleDictionaryBatchDelete(app),
      enable: () => void Dictionary.handleDictionaryEnable(app),
      disable: () => void Dictionary.handleDictionaryDisable(app)
    },
    pickup: {
      select: (id) => Pickup.selectPickupEntry(app, id),
      edit: (id) => Pickup.handlePickupActionEdit(app, id),
      remove: (id) => Pickup.handlePickupActionDelete(app, id)
    }
  };
  const dictionaryDialogs = {
    submitAdd: () => void Dictionary.addTerm(app),
    closeAdd: () => Dictionary.closeDictionaryAddDialog(app),
    submitEdit: () => void Dictionary.handleDictionaryEditSubmit(app),
    closeEdit: () => Dictionary.closeDictionaryEditDialog(app),
    answerConfirm: (accepted) => Dictionary.answerDictionaryConfirm(app, accepted)
  };
  const pickup = {
    setFilter: (value) => Pickup.setPickupFilter(app, value),
    submitAdd: () => void Pickup.handlePickupFormSubmit(app),
    closeAdd: () => Pickup.closePickupAddDialog(app),
    submitEdit: () => void Pickup.handlePickupEditSubmit(app),
    closeEdit: () => Pickup.closePickupEditDialog(app),
    acceptDelete: () => void Pickup.handlePickupDelete(app),
    closeConfirm: () => Pickup.closePickupConfirmDialog(app)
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
    switchSubTab: (value) => Questions.switchSubTab(app, value),
    switchGenre: (value) => Questions.switchGenre(app, value),
    exportUnanswered: () => Questions.exportUnansweredCsv(app),
    exportAnswered: () => Questions.exportAnsweredCsv(app),
    display: () => void Questions.handleDisplay(app),
    clear: () => void Questions.clearNowShowing(app),
    unanswer: () => void Questions.handleUnanswer(app),
    edit: () => UIHelpers.handleEdit(app),
    batchUnanswer: () => void Questions.handleBatchUnanswer(app),
    selectAll: (checked) => Questions.handleSelectAll(app, checked)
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
    toggle: () => SideTelop.toggleSideTelopPanel(app),
    select: (index) => SideTelop.selectSideTelop(app, index),
    activate: (index) => SideTelop.activateSideTelop(app, index),
    add: () => SideTelop.handleSideTelopAddRequest(app),
    edit: () => SideTelop.handleSideTelopEditRequest(app),
    remove: () => SideTelop.handleSideTelopDeleteRequest(app),
    registerDialog: (element) => SideTelop.registerSideTelopDialog(app, element),
    submitDialog: () => SideTelop.handleSideTelopDialogSubmit(app),
    closeDialog: () => SideTelop.closeSideTelopDialog(app)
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
