// question-list-controller.js: OperatorApp の state から、質問の一覧の状態（question-list-state.js）に中身を入れます。
// OperatorApp は Vue の外で state を書き換えるため、次の2つをきっかけに state を読み直します。
// - app.questionListRefresh（questions.js の renderQuestions から呼ばれる）
// - 一覧が読むプロパティへの代入（state-observer.js で検知。ログアウト時の state の作り直しも含む）
// 選んだ質問は state.selectedRowData に書き戻し、操作のバー（refreshActionPanel）を新しくします。
import { nextTick, markRaw } from "vue";
import {
  buildSelectedRowData,
  normalizeLiveReference,
  resolveDisplayScheduleKey
} from "../../scripts/operator/question-list-model.js";
import { observeProperties } from "../../scripts/operator/state-observer.js";
import { questionListState, visibleQuestions, setChecked, keepVisibleChecks } from "./question-list-state.js";

// 一覧に使う OperatorApp のプロパティ。代入されたら読み直す（resolveNormalScheduleKey・getCurrentScheduleKey が読むものも含む）
const OBSERVED_APP_KEYS = ["state", "pageContext", "operatorPresenceSessionId"];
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

/**
 * @param {import('../../scripts/operator/app.js').OperatorApp} app
 * @param {{
 *   resolveNormalScheduleKey: (app: unknown) => string,
 *   loading: { uids: Set<string>, states: Map<string, { expectedAnswered: boolean, previousAnswered: boolean }> },
 *   state?: typeof questionListState,
 *   doc?: Document | null
 * }} deps questions.js の resolveNormalScheduleKey と loadingUids・loadingUidStates（Firebase を読むので外から渡す）
 */
export function createQuestionListController(
  app,
  { resolveNormalScheduleKey, loading, state = questionListState, doc = globalThis.document ?? null }
) {
  let refreshQueued = false;
  let stopObservingApp = null;
  let stopObservingState = null;

  /** 選んでいる質問を最新の内容で state.selectedRowData に書き戻す（絞り込みで見えなくなったら選択を外す） */
  function syncSelection() {
    const appState = app.state;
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
    const appState = app.state;
    const uid = appState?.lastDisplayedUid ? String(appState.lastDisplayedUid) : "";
    if (!uid) return;
    state.flashUid = uid;
    appState.lastDisplayedUid = null;
    void nextTick(() => {
      if (state.flashUid === uid) state.flashUid = "";
    });
  }

  /** OperatorApp の state を読み直して一覧の状態に入れる */
  function refresh() {
    const appState = app.state;
    if (!appState) return;
    const allQuestions = Array.isArray(appState.allQuestions) ? appState.allQuestions : [];
    // OperatorApp はレコードを直接書き換えるので、配列を作り直して Vue に伝える（中身はカードに渡す値で比べる）
    state.questions = markRaw(allQuestions.slice());
    state.filter = {
      subTab: appState.currentSubTab || "all",
      genre: typeof appState.currentGenre === "string" ? appState.currentGenre.trim() : "",
      // テロップ操作パネルの日程を優先し、無ければ選んでいる日程
      scheduleKey: resolveDisplayScheduleKey(appState.displaySession) || resolveNormalScheduleKey(app)
    };
    state.selectedUid = appState.selectedRowData ? String(appState.selectedRowData.uid || "") : "";
    state.live = normalizeLiveReference(appState.renderState?.nowShowing || appState.displaySession?.nowShowing || null);
    state.loadingUids = markRaw(settleLoadingUids(state.questions, loading.uids, loading.states));
    takeFlash();
    keepVisibleChecks(state);
    syncSelection();
    app.refreshActionPanel?.();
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
    if (!app.state) return;
    state.selectedUid = "";
    app.state.selectedRowData = null;
    app.refreshActionPanel?.();
  }

  /** カードを押したとき。選んでいるカードをもう一度押すと選択を外す */
  function select(uid) {
    if (!app.state) return;
    const question = visibleQuestions(state).find((item) => String(item.UID) === uid);
    if (!question) return;
    if (state.selectedUid === uid) {
      clearSelection();
      return;
    }
    state.selectedUid = uid;
    app.state.selectedRowData = buildSelectedRowData(question);
    app.refreshActionPanel?.();
  }

  /** カードのチェックを付け外ししたとき */
  function check(uid, checked) {
    setChecked(uid, checked, state);
    app.refreshActionPanel?.();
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

  // Esc で選択を外す
  function handleKeydown(event) {
    if (event.key === "Escape" && state.selectedUid) {
      clearSelection();
    }
  }

  function observeState(appState) {
    stopObservingState?.();
    stopObservingState = observeProperties(appState, OBSERVED_STATE_KEYS, requestRefresh);
  }

  function start() {
    app.questionListRefresh = requestRefresh;
    // renderQuestions を呼ばずに state を変える経路もあるので、プロパティへの代入も検知する
    observeState(app.state);
    stopObservingApp = observeProperties(app, OBSERVED_APP_KEYS, (key, value) => {
      if (key === "state") observeState(value);
      requestRefresh();
    });
    refresh();
    app.dom?.cardsContainer?.addEventListener("click", handleContainerClick);
    doc?.addEventListener("keydown", handleKeydown);
  }

  function stop() {
    stopObservingApp?.();
    stopObservingApp = null;
    stopObservingState?.();
    stopObservingState = null;
    if (app.questionListRefresh === requestRefresh) app.questionListRefresh = null;
    app.dom?.cardsContainer?.removeEventListener("click", handleContainerClick);
    doc?.removeEventListener("keydown", handleKeydown);
  }

  return { start, stop, refresh, requestRefresh, select, clearSelection, check };
}
