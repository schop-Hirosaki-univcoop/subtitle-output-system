// mount.js: テロップ操作の Vue の部品を、events の画面に置いた場所にマウントします。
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
import QuestionEditDialog from "../components/operator/QuestionEditDialog.vue";
import { mountAt, mountAll } from "../mount.js";
import { QUESTION_LIST_KEY } from "./question-list-state.js";
import { createQuestionListController } from "./question-list-controller.js";
import { TOOL_LISTS_KEY } from "./tool-lists-state.js";
import { DICTIONARY_DIALOGS_KEY } from "./dictionary-state.js";
import { PICKUP_KEY } from "./pickup-state.js";
import { TELOP_CONTROLS_KEY } from "./telop-controls-state.js";
import { SIDE_TELOP_KEY } from "./side-telop-state.js";
import { LOGS_KEY } from "./logs-state.js";
import { CHANNEL_BANNER_KEY } from "./channel-banner-state.js";
import { resolveNormalScheduleKey, switchSubTab, switchGenre } from "./telop-context.js";
import { loadingUids, loadingUidStates, telopActions } from "./telop-actions.js";
import { lockDisplayToCurrentSchedule } from "./display-lock.js";
import { operatorState } from "./operator-state.js";
import { dictionaryListActions, dictionaryDialogActions } from "./dictionary.js";
import { logsActions } from "./logs.js";
import { pickupActions, pickupListActions } from "./pickup.js";
import { sideTelopActions } from "./side-telop.js";
import { openQuestionEdit } from "./question-edit.js";

/**
 * テロップ操作の部品をすべてマウントします（テロップ操作を始めるときに1回）。
 * @param {Document} doc
 * @returns {import('vue').App[]}
 */
export function mountOperatorUi(doc = document) {
  return [
    mountQuestionList(doc),
    ...mountToolLists(doc),
    ...mountTelopControls(doc),
    ...mountSideTelop(doc),
    // 操作ログ（枠の <section id="op-logs-panel"> は、パネルの切り替えが hidden で開閉するので残す）
    mountAt(doc, "op-logs-panel", LogsPanel, [
      [LOGS_KEY, logsActions]
    ]),
    // バナー。利用者が明示的に押した「固定」は、表示中の割り当てを前提に引き継ぐ
    mountAt(doc, "op-channel-banner-root", ChannelBanner, [
      [CHANNEL_BANNER_KEY, { lock: () => lockDisplayToCurrentSchedule({ takeover: true }) }]
    ]),
    // 質問の原稿を直すダイアログ（確認は events の画面の確認のダイアログを使う）
    mountAt(doc, "op-edit-dialog-root", QuestionEditDialog),
    mountAt(doc, "op-toast-root", ToastStack)
  ].filter(Boolean);
}

/** 質問の一覧。テロップ操作の状態と結び付ける（question-list-controller.js） */
function mountQuestionList(doc) {
  const container = doc.getElementById("op-questions-cards");
  if (!container?.id) {
    console.warn("[Vue] 質問一覧のマウント先が見つかりません");
    return null;
  }
  const controller = createQuestionListController({ state: operatorState, cardsContainer: container }, {
    resolveNormalScheduleKey,
    loading: { uids: loadingUids, states: loadingUidStates },
  });
  const vueApp = mountAt(doc, container.id, QuestionList, [
    [QUESTION_LIST_KEY, { select: (uid) => controller.select(uid), check: (uid, checked) => controller.check(uid, checked) }]
  ]);
  if (vueApp) controller.start();
  return vueApp;
}

/** ルビ辞書と Pick Up Question の一覧・操作のバー・ダイアログ */
function mountToolLists(doc) {
  const actions = {
    dictionary: dictionaryListActions,
    pickup: pickupListActions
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
      [DICTIONARY_DIALOGS_KEY, dictionaryDialogActions],
      [PICKUP_KEY, pickupActions]
    ]
  );
}

/** テロップ操作パネルの帯・操作のバー・全選択 */
function mountTelopControls(doc) {
  const actions = { ...telopActions, switchSubTab, switchGenre, edit: () => openQuestionEdit() };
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
function mountSideTelop(doc) {
  return mountAll(
    doc,
    [
      ["side-telop-root", SideTelopPanel],
      ["side-telop-dialog-root", SideTelopDialog]
    ],
    [[SIDE_TELOP_KEY, sideTelopActions]]
  );
}
