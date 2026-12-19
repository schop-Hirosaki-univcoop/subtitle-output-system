// telop.js: テロップ操作を始めます（events の画面が、ログインしたときかパネルを開いたときに読み込む。src/events/operator-embed.js）。
// 部品をマウントし、状態の見張りとログインの状態の知らせを始める。events の画面からは window.operatorEmbed で操作する。
import { watch } from "vue";
import { operatorState, operatorSession } from "./operator-state.js";
import { mountOperatorUi } from "./mount.js";
import { initSideTelop, toggleSideTelopPanel } from "./side-telop.js";
import { initDictionary, enabledDictionaryEntries, openDictionaryAddDialog, refreshDictionary } from "./dictionary.js";
import { openPickupAddDialog, refreshPickupQuestions } from "./pickup.js";
import { setLogsPanelActive } from "./logs.js";
import { refreshQuestionList } from "./question-list-controller.js";
import { refreshRenderSummary } from "./render-monitor.js";
import { probeDisplayPage } from "./display-monitor.js";
import { evaluateScheduleConflict } from "./display-lock.js";
import {
  emptyPageContext,
  applyContextToState,
  applyEventsContext,
  applyPreferredSubTab,
  updateScheduleContext,
  followActiveChannel
} from "./telop-context.js";
import { handleAuthState, showLoggedOutState, waitUntilReady } from "./telop-session.js";
import { operatorContext } from "../events/operator-embed.js";
import { operatorContextSignature } from "../lib/operator-context.js";
import { auth, onAuthStateChanged } from "../../scripts/shared/firebase/client.js";

/** 見出しに置いたボタン（events の画面の HTML にある）と、押したときの操作 */
const HEADER_BUTTONS = [
  ["op-dictionary-open-add-button", () => openDictionaryAddDialog()],
  ["op-fetch-dictionary-button", () => void refreshDictionary()],
  ["op-pickup-open-add-button", () => openPickupAddDialog()],
  ["op-pickup-refresh-button", () => void refreshPickupQuestions()]
];

operatorSession.pageContext = emptyPageContext();
applyContextToState();

// 部品をマウントしてから見張りを始める（質問の一覧の読み直しを取りこぼさない）
mountOperatorUi(document);
HEADER_BUTTONS.forEach(([id, action]) => document.getElementById(id)?.addEventListener("click", action));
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
followActiveChannel();
probeDisplayPage().catch(() => {});
onAuthStateChanged(auth, handleAuthState);

// events の画面から操作するもの（src/events/operator-embed.js・keyboard.js）
window.operatorEmbed = {
  waitUntilReady,
  /** 操作ログのパネルを開いた・閉じたとき。ルビ辞書はログインしている間ずっと購読しているので使わない */
  setToolPanelsActive({ logs } = {}) {
    if (typeof logs === "boolean") setLogsPanelActive(logs);
  },
  /** 右サイドテロップの欄を開く（たたんでいれば開く。Alt+T から） */
  openSideTelopPanel() {
    toggleSideTelopPanel(true);
  },
  /** ログアウトしたとき、中身を空にする */
  reset() {
    try {
      showLoggedOutState();
    } catch (error) {
      console.error("operatorEmbed.reset failed", error);
    }
  }
};
