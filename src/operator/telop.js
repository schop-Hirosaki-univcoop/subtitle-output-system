// telop.js: テロップ操作を始めます（EventsApp.vue が、描いたあとで1回だけ initTelop を呼ぶ）。
// 部品は events の画面（EventsWorkspace.vue・AppDialogs.vue）の中にあり、操作は telopProvides で渡す。
import { effectScope, watch } from "vue";
import { operatorState, operatorSession } from "./operator-state.js";
import { createQuestionListController, refreshQuestionList } from "./question-list-controller.js";
import { QUESTION_LIST_KEY } from "./question-list-state.js";
import { TOOL_LISTS_KEY } from "./tool-lists-state.js";
import { DICTIONARY_DIALOGS_KEY } from "./dictionary-state.js";
import { PICKUP_KEY } from "./pickup-state.js";
import { TELOP_CONTROLS_KEY } from "./telop-controls-state.js";
import { SIDE_TELOP_KEY } from "./side-telop-state.js";
import { LOGS_KEY } from "./logs-state.js";
import { CHANNEL_BANNER_KEY } from "./channel-banner-state.js";
import { initSideTelop, sideTelopActions } from "./side-telop.js";
import { initDictionary, enabledDictionaryEntries, dictionaryListActions, dictionaryDialogActions } from "./dictionary.js";
import { pickupActions, pickupListActions } from "./pickup.js";
import { logsActions } from "./logs.js";
import { telopActions, loadingUids, loadingUidStates } from "./telop-actions.js";
import { openQuestionEdit } from "./question-edit.js";
import { refreshRenderSummary } from "./render-monitor.js";
import { probeDisplayPage } from "./display-monitor.js";
import { evaluateScheduleConflict, lockDisplayToCurrentSchedule } from "./display-lock.js";
import {
  emptyPageContext,
  applyContextToState,
  applyEventsContext,
  applyPreferredSubTab,
  updateScheduleContext,
  followActiveChannel,
  resolveNormalScheduleKey,
  switchSubTab,
  switchGenre
} from "./telop-context.js";
import { handleAuthState } from "./telop-session.js";
import { operatorContext } from "../events/telop-link.js";
import { operatorContextSignature } from "../lib/operator-context.js";
import { auth, onAuthStateChanged } from "../../scripts/shared/firebase/client.js";

/** 質問の一覧（テロップ操作の状態と結び付ける。枠の外を押したら選択を外す） */
const questionList = createQuestionListController(
  {
    state: operatorState,
    get cardsContainer() {
      return document.getElementById("op-questions-cards");
    }
  },
  { resolveNormalScheduleKey, loading: { uids: loadingUids, states: loadingUidStates } }
);

/** テロップ操作の部品に渡す操作（EventsApp.vue が provide する） */
export const telopProvides = [
  [QUESTION_LIST_KEY, { select: (uid) => questionList.select(uid), check: (uid, checked) => questionList.check(uid, checked) }],
  [TOOL_LISTS_KEY, { dictionary: dictionaryListActions, pickup: pickupListActions }],
  [DICTIONARY_DIALOGS_KEY, dictionaryDialogActions],
  [PICKUP_KEY, pickupActions],
  [TELOP_CONTROLS_KEY, { ...telopActions, switchSubTab, switchGenre, edit: () => openQuestionEdit() }],
  [SIDE_TELOP_KEY, sideTelopActions],
  [LOGS_KEY, logsActions],
  // 利用者が明示的に押した「固定」は、表示中の割り当てを前提に引き継ぐ
  [CHANNEL_BANNER_KEY, { lock: () => lockDisplayToCurrentSchedule({ takeover: true }) }]
];

/**
 * テロップ操作を始めます：見張り・購読・ログインの状態の知らせ。
 * @returns {() => void} 止める
 */
export function initTelop() {
  operatorSession.pageContext = emptyPageContext();
  applyContextToState();
  const scope = effectScope(true);
  scope.run(() => {
    questionList.start();
    // 右サイドテロップとルビ辞書は、ログインしている間、扱っている日程・辞書を購読する
    initSideTelop();
    initDictionary();
    applyPreferredSubTab();
    // 質問の一覧（operator-state.js で computed で求める）が変わったら、日程の文脈・購読・一覧を合わせる
    watch(
      () => operatorState.allQuestions,
      () => {
        updateScheduleContext({ onlyIfChanged: true });
        followActiveChannel();
        refreshQuestionList();
      }
    );
    // ルビ辞書が変わったら、送出中の表示のルビを付け直す
    watch(enabledDictionaryEntries, () => refreshRenderSummary());
    // 日程の情報が変わったら、ディスプレイの自動の固定を確かめ直す
    watch(() => operatorState.scheduleMetadata, () => evaluateScheduleConflict());
    // events の画面で選んでいるもの（文脈）が変わったら、状態に入れる
    watch(
      () => operatorContextSignature(operatorContext.value),
      () => applyEventsContext(operatorContext.value)
    );
  });
  followActiveChannel();
  probeDisplayPage().catch(() => {});
  const stopAuth = onAuthStateChanged(auth, handleAuthState);
  return () => {
    stopAuth();
    questionList.stop();
    scope.stop();
  };
}
