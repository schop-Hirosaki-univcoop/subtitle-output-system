// question-list-controller.js: テロップ操作の状態（operator-state.js）から、質問の一覧の状態（question-list-state.js）に中身を入れます。
// 次の2つをきっかけに読み直します。
// - refreshQuestionList（送出の状態などが変わったとき。telop-context.js・render-monitor.js などが呼ぶ）
// - 一覧が読む状態の変化（operator-state.js を見張る。ログアウトで初めに戻したときも含む）
// 選んだ質問は state.selectedRowData に書き戻します（操作のバーは src/operator/telop-view.js が状態から求める）。
import { nextTick, markRaw, watch } from "vue";
import {
  buildSelectedRowData,
  normalizeLiveReference,
  resolveDisplayScheduleKey
} from "../lib/question-list-model.js";
import { operatorState, operatorSession } from "./operator-state.js";
import { questionListState, visibleQuestions, setChecked, keepVisibleChecks } from "./question-list-state.js";

// 一覧に使う状態。変わったら読み直す（resolveNormalScheduleKey・getCurrentScheduleKey が読むものも含む）
const OBSERVED_STATE_KEYS = [
  "allQuestions",
  "selectedRowData",
  "lastDisplayedUid",
  "renderState",
  "displaySession",
  "currentSubTab",
  "currentGenre",
  "currentSchedule",
  "committedScheduleKey",
  "lastNormalSchedule",
  "activeEventId",
  "activeScheduleId",
  "activeScheduleLabel",
  "scheduleMetadata"
];

function isSameRowData(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((key) => a[key] === b[key]);
}

/**
 * 未回答に戻す操作の反映を待っている質問のうち、反映が済んだものを外し、残りを返します。
 * @param {Array<Record<string, unknown>>} questions
 * @param {Set<string>} uids questions.js の loadingUids（書き換える）
 * @param {Map<string, { expectedAnswered: boolean, previousAnswered: boolean }>} states
 */
export function settleLoadingUids(questions, uids, states) {
  uids.forEach((uid) => {
    const question = questions.find((q) => String(q.UID) === uid);
    const loadingState = states.get(uid);
    if (
      question &&
      loadingState &&
      loadingState.expectedAnswered === false &&
      loadingState.previousAnswered === true &&
      !question["回答済"]
    ) {
      uids.delete(uid);
      states.delete(uid);
    }
  });
  return new Set(uids);
}

/** 動いている一覧の「読み直す」（1つだけ） */
let activeRefresh = null;

/** 質問の一覧を読み直します（次の描画の前にまとめて1回） */
export function refreshQuestionList() {
  activeRefresh?.();
}

/**
 * @param {{ state: object, cardsContainer?: HTMLElement | null }} host state はテロップ操作の状態、cardsContainer は一覧の枠（外側を押したら選択を外す）
 * @param {{
 *   resolveNormalScheduleKey: () => string,
 *   loading: { uids: Set<string>, states: Map<string, { expectedAnswered: boolean, previousAnswered: boolean }> },
 *   state?: typeof questionListState,
 *   doc?: Document | null
 * }} deps telop-context.js の resolveNormalScheduleKey と、telop-actions.js の loadingUids・loadingUidStates
 */
export function createQuestionListController(
  host,
  { resolveNormalScheduleKey, loading, state = questionListState, doc = globalThis.document ?? null }
) {
  let refreshQueued = false;
  let stopWatching = null;

  /** 選んでいる質問を最新の内容で state.selectedRowData に書き戻す（絞り込みで見えなくなったら選択を外す） */
  function syncSelection() {
    const appState = host.state;
    if (!appState) return;
    const uid = state.selectedUid;
    const visible = uid ? visibleQuestions(state).find((item) => String(item.UID) === uid) : null;
    const next = visible ? buildSelectedRowData(visible) : null;
    if (!visible) state.selectedUid = "";
    // 代入すると読み直しが起きるので、中身が変わったときだけ書き戻す
    if (!isSameRowData(appState.selectedRowData, next)) {
      appState.selectedRowData = next;
    }
  }

  /** 送出した直後の質問を1回だけ光らせる（光らせたら印を消し、同じ質問をもう一度送出しても光るようにする） */
  function takeFlash() {
    const appState = host.state;
    const uid = appState?.lastDisplayedUid ? String(appState.lastDisplayedUid) : "";
    if (!uid) return;
    state.flashUid = uid;
    appState.lastDisplayedUid = null;
    void nextTick(() => {
      if (state.flashUid === uid) state.flashUid = "";
    });
  }

  /** テロップ操作の状態を読み直して一覧の状態に入れる */
  function refresh() {
    const appState = host.state;
    if (!appState) return;
    const allQuestions = Array.isArray(appState.allQuestions) ? appState.allQuestions : [];
    // 配列を作り直して Vue に伝える（中身はカードに渡す値で比べる）
    state.questions = markRaw(allQuestions.slice());
    state.filter = {
      subTab: appState.currentSubTab || "all",
      genre: typeof appState.currentGenre === "string" ? appState.currentGenre.trim() : "",
      // テロップ操作パネルの日程を優先し、無ければ選んでいる日程
      scheduleKey: resolveDisplayScheduleKey(appState.displaySession) || resolveNormalScheduleKey()
    };
    state.selectedUid = appState.selectedRowData ? String(appState.selectedRowData.uid || "") : "";
    state.live = normalizeLiveReference(appState.renderState?.nowShowing || appState.displaySession?.nowShowing || null);
    state.loadingUids = markRaw(settleLoadingUids(state.questions, loading.uids, loading.states));
    takeFlash();
    keepVisibleChecks(state);
    syncSelection();
  }

  /** 読み直しの依頼。同じタイミングの依頼は1回にまとめる */
  function requestRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    queueMicrotask(() => {
      refreshQueued = false;
      refresh();
    });
  }

  function clearSelection() {
    if (!host.state) return;
    state.selectedUid = "";
    host.state.selectedRowData = null;
  }

  /** カードを押したとき。選んでいるカードをもう一度押すと選択を外す */
  function select(uid) {
    if (!host.state) return;
    const question = visibleQuestions(state).find((item) => String(item.UID) === uid);
    if (!question) return;
    if (state.selectedUid === uid) {
      clearSelection();
      return;
    }
    state.selectedUid = uid;
    host.state.selectedRowData = buildSelectedRowData(question);
  }

  /** カードのチェックを付け外ししたとき */
  function check(uid, checked) {
    setChecked(uid, checked, state);
  }

  // 一覧の余白を押したら選択を外す
  function handleContainerClick(event) {
    const target = event.target;
    if (
      target instanceof Element &&
      !target.closest(".q-card") &&
      !target.closest(".row-checkbox") &&
      !target.closest(".q-check")
    ) {
      clearSelection();
    }
  }

  // Esc で選択を外す（ダイアログを閉じるのに使われた Esc は除く。events の画面のキー操作が先に受けて preventDefault する）
  function handleKeydown(event) {
    if (event.key === "Escape" && !event.defaultPrevented && state.selectedUid) {
      clearSelection();
    }
  }

  function start() {
    activeRefresh = requestRefresh;
    // renderQuestions を呼ばずに状態を変える経路もあるので、状態の変化も見張る
    stopWatching = watch(
      () => [...OBSERVED_STATE_KEYS.map((key) => operatorState[key]), operatorSession.pageContext],
      requestRefresh
    );
    refresh();
    host.cardsContainer?.addEventListener("click", handleContainerClick);
    doc?.addEventListener("keydown", handleKeydown);
  }

  function stop() {
    stopWatching?.();
    stopWatching = null;
    if (activeRefresh === requestRefresh) activeRefresh = null;
    host.cardsContainer?.removeEventListener("click", handleContainerClick);
    doc?.removeEventListener("keydown", handleKeydown);
  }

  return { start, stop, refresh, requestRefresh, select, clearSelection, check };
}
