// app.js: オペレーター向け操作画面のブートストラップとユーザー操作制御を担います。
import {
  auth,
  onAuthStateChanged,
  onValue,
  questionIntakeEventsRef,
  questionIntakeSchedulesRef,
  ref,
  database,
  query,
  orderByChild
} from "../shared/firebase/client.js";
import { equalTo } from "../shared/firebase/sdk-database.js";
import { createEventQuestionSource } from "../../src/services/event-question-source.js";
import { normalizeEventId } from "../shared/channel-paths.js";
import {
  questionStatusEventPath,
  QUESTION_INTAKE_TOKENS_PATH,
  NORMAL_QUESTIONS_PATH,
  PICKUP_QUESTIONS_PATH
} from "../shared/rtdb-paths.js";
import { queryDom } from "./dom.js";
import { createApiClient } from "./api-client.js";
import { showToast } from "../../src/operator/toast-state.js";
import { setAllChecked } from "../../src/operator/question-list-state.js";
import { DisplayMonitor } from "./display-monitor.js";
import { startViewRefresh } from "./view-refresh.js";
import { createConfirmDialogState, applyConfirmOptions } from "../../src/shared/confirm-dialog-state.js";
import * as Questions from "./questions.js";
import * as Dictionary from "./panels/dictionary-panel.js";
import * as Logs from "./panels/logs-panel.js";
import * as Display from "./display.js";
import * as UIHelpers from "./ui-helpers.js";
import * as Pickup from "./panels/pickup-panel.js";
import * as SideTelop from "./panels/side-telop-panel.js";
import { ContextManager } from "./context-manager.js";
import { AuthManager } from "./auth-manager.js";
import { PresenceManager } from "./presence-manager.js";
import { ChannelManager } from "./channel-manager.js";
import { UIRenderer } from "./ui-renderer.js";
import { telopControlsState } from "../../src/operator/telop-controls-state.js";
import {
  operatorState,
  operatorSession,
  resetOperatorState,
  questionSources
} from "../../src/operator/operator-state.js";
import { buildQuestionList } from "../../src/lib/operator-questions.js";
import { watch, watchEffect } from "vue";
import { isTypingInField } from "../shared/key-utils.js";

// ============================================================================
// 状態管理
// ============================================================================

/** HTML に置いたボタンと、押したときに呼ぶ処理（パネルのファイルの関数。第1引数は app） */
const DOM_EVENT_BINDINGS = [
  { element: "fetchDictionaryButton", type: "click", handler: Dictionary.fetchDictionary },
  { element: "dictionaryOpenAddButton", type: "click", handler: Dictionary.openDictionaryAddDialog },
  { element: "pickupOpenAddButton", type: "click", handler: Pickup.openPickupAddDialog },
  { element: "pickupRefreshButton", type: "click", handler: Pickup.fetchPickupQuestions },
  { element: "editCancelButton", type: "click", handler: UIHelpers.closeEditDialog },
  { element: "editSaveButton", type: "click", handler: UIHelpers.handleEditSubmit },
];

const OPERATOR_PRESENCE_HEARTBEAT_MS = 60_000;


/**
 * DOMイベントの一覧定義を走査し、対応するハンドラをアプリケーションに紐付けます。
 * Guard条件がある場合は評価し、利用不可のUI要素にはイベントを登録しません。
 * @param {OperatorApp} app
 */
function bindDomEvents(app) {
  DOM_EVENT_BINDINGS.forEach(({ element, type, handler, guard }) => {
    if (typeof guard === "function" && !guard(app)) {
      return;
    }
    const target = app.dom[element];
    if (!target || typeof target.addEventListener !== "function") {
      return;
    }
    target.addEventListener(type, (event) => handler(app, event));
  });
}

export class OperatorApp {
  /** テロップ操作の状態（src/operator/operator-state.js） */
  get state() {
    return operatorState;
  }

  get isAuthorized() {
    return operatorSession.isAuthorized;
  }

  set isAuthorized(value) {
    operatorSession.isAuthorized = Boolean(value);
  }

  get pageContext() {
    return operatorSession.pageContext;
  }

  set pageContext(value) {
    operatorSession.pageContext = value && typeof value === "object" ? value : {};
  }

  get operatorIdentity() {
    return operatorSession.operatorIdentity;
  }

  set operatorIdentity(value) {
    operatorSession.operatorIdentity = value;
  }

  /**
   * 画面構築時にDOMキャッシュと初期状態を準備し、埋め込みモードなどの文脈情報を読み取ります。
   * 重い初期化処理はinitで遅延実行するため、ここでは純粋な状態生成に留めます。
   */
  constructor() {
    this.dom = queryDom();
    this.api = createApiClient(auth, onAuthStateChanged);
    
    // 認証管理の初期化
    this.authManager = new AuthManager(this);
    
    // プレゼンス管理の初期化（contextManager.applyContextToStateで必要）
    this.presenceManager = new PresenceManager(this);
    
    // コンテキスト管理の初期化
    this.contextManager = new ContextManager(this);
    this.pageContext = ContextManager.emptyPageContext();
    this.initialPageContext = ContextManager.emptyPageContext();
    this.contextManager.applyContextToState();
    
    // チャンネル管理の初期化
    this.channelManager = new ChannelManager(this);
    
    // UI描画の初期化
    this.uiRenderer = new UIRenderer(this);

    this.lastUpdatedAt = 0;
    this.renderTicker = null;
    // 選んでいるイベントの質問だけを購読する（event-question-source.js）
    this.questionSource = createEventQuestionSource({
      database,
      ops: { ref, query, orderByChild, equalTo, onValue },
      paths: { tokens: QUESTION_INTAKE_TOKENS_PATH, normal: NORMAL_QUESTIONS_PATH, pickup: PICKUP_QUESTIONS_PATH },
      onChange: ({ normal, pickup, tokens }) => {
        questionSources.questions = { normal, pickup };
        questionSources.tokens = tokens;
      },
      onPickup: (pickup) => Pickup.receivePickupSnapshot(this, pickup),
      onPickupError: (error) => Pickup.handlePickupSnapshotError(this, error)
    });
    this.displayMonitor = new DisplayMonitor(this);
    this.updateTriggerUnsubscribe = null;
    this.renderUnsubscribe = null;
    this.currentRenderPath = null;
    this.logsUpdateTimer = null;
    this.eventsUnsubscribe = null;
    this.schedulesUnsubscribe = null;
    this.dictionaryUnsubscribe = null;
    this.dictionaryData = [];
    this.dictionaryEntries = [];
    this.dictionarySelectedId = "";
    this.dictionaryBatchSelection = new Set();
    this.dictionaryConfirmResolver = null;
    this.dictionaryConfirmLastFocused = null;
    this.dictionaryEditState = { uid: "", originalTerm: "", originalRuby: "", lastFocused: null };
    this.dictionaryLoaderCompleted = false;
    this.pickupEntries = [];
    this.pickupLoaded = false;
    this.pickupActiveFilter = "all";
    this.pickupAddLastFocused = null;
    this.pickupEditState = { uid: "", lastFocused: null };
    this.pickupConfirmState = { uid: "", lastFocused: null, question: "" };
    this.pickupLoaderCompleted = false;
    this.sideTelopUnsubscribe = null;
    this.dictionaryLoaded = false;
    this.logsLoaded = false;
    this.logsLoaderCompleted = false;
    this.logsLoaderHasData = false;
    this.logsLoaderMonitorReady = false;
    this.activeDialog = null;
    this.dialogLastFocused = null;
    this.pendingEditUid = null;
    this.pendingEditOriginal = "";
    this.editSubmitting = false;
    this.confirmState = { resolver: null, keydownHandler: null, lastFocused: null };
    this.confirmDialogState = createConfirmDialogState();
    this.preflightContext = null;

    this.toast = showToast;
    // ダイアログのキー操作（開いている間だけ document に付け外しするので、同じ関数を使い続ける）
    this.handleDialogKeydown = (event) => UIHelpers.handleDialogKeydown(this, event);
    Pickup.applyInitialPickupState(this);
    if (typeof Dictionary.resetDictionaryLoader === "function") {
      Dictionary.resetDictionaryLoader(this);
    }
    if (typeof Pickup.resetPickupLoader === "function") {
      Pickup.resetPickupLoader(this);
    }
    if (typeof Logs.resetLogsLoader === "function") {
      Logs.resetLogsLoader(this);
    }
    this.redirectingToIndex = false;
    this.embedReadyDeferred = null;
  }













  /**
   * 現在選択中のイベント/日程を送出端末にロックさせます。
   * サイレントモードや自動ロック時の挙動をオプションで制御します。
   * @param {{ silent?: boolean, autoLock?: boolean }} options
   */
  lockDisplayToCurrentSchedule(options = {}) {
    const { eventId, scheduleId } = this.channelManager.getActiveChannel();
    const normalizedEvent = String(eventId || "").trim();
    if (!normalizedEvent) {
      this.toast("イベントが選択されていません。", "error");
      return;
    }
    const scheduleKey = this.channelManager.getCurrentScheduleKey();
    const label = this.channelManager.resolveScheduleLabel(scheduleKey, this.state?.activeScheduleLabel, scheduleId);
    return this.channelManager.lockDisplayToSchedule(eventId, scheduleId, label, options);
  }




  /**
   * 現在開いている任意のダイアログを閉じ、関連する状態をクリアします。
   */
  closeActiveDialog() {
    if (!this.activeDialog) {
      return;
    }
    if (this.activeDialog === this.dom.editDialog) {
      UIHelpers.closeEditDialog(this);
      return;
    }
    UIHelpers.closeDialog(this, this.activeDialog);
  }



  /**
   * 埋め込み準備待機に使用しているDeferredを解決します。
   */
  resolveEmbedReady() {
    if (this.embedReadyDeferred?.resolve) {
      this.embedReadyDeferred.resolve();
    }
    this.embedReadyDeferred = null;
  }

  /**
   * アプリケーションの初期化エントリーポイント。
   * 認証状態監視やUI初期化を開始します。
   */
  init() {
    this.setupEventListeners();
    this.applyPreferredSubTab();
    // 質問の一覧は、届いたデータ・質問の状態・扱っている日程から作り直す（作り直したら、日程の文脈・送出の購読・一覧を合わせる）
    this.stopQuestionList = watchEffect(() => {
      operatorState.allQuestions = buildQuestionList(
        operatorState.questionsByUid,
        operatorState.questionStatusEvent,
        this.channelManager.getActiveChannel() || { eventId: "", scheduleId: "" },
        {
          scheduleMetadata: operatorState.scheduleMetadata,
          eventsById: operatorState.eventsById,
          tokensByToken: operatorState.tokensByToken
        }
      );
    });
    watch(
      () => operatorState.allQuestions,
      () => {
        Questions.updateScheduleContext(this, { onlyIfChanged: true });
        this.channelManager.refreshChannelSubscriptions();
        Questions.renderQuestions(this);
      }
    );
    // 日程の情報が変わったら、ディスプレイとの日程の食い違いを判定し直す
    watch(() => operatorState.scheduleMetadata, () => this.channelManager.evaluateScheduleConflict());
    // バナーと送出の操作は、決めるための値が変わったら描き直す（view-refresh.js）
    this.viewRefresh = startViewRefresh(this);
    this.attachRenderMonitor();
    this.displayMonitor.probeAsset().catch(() => {});
    onAuthStateChanged(auth, (user) => {
      this.authManager.handleAuthState(user);
    });
  }

  /**
   * DOMイベントのバインディングと画面固有の初期描画をまとめて実行します。
   */
  setupEventListeners() {
    bindDomEvents(this);
    if (this.dom.editDialog) {
      this.dom.editDialog.addEventListener("click", (event) => {
        if (event.target instanceof HTMLElement && event.target.dataset.dialogDismiss) {
          event.preventDefault();
          UIHelpers.closeEditDialog(this);
        }
      });
    }
    // 確認のダイアログの外側（背景）を押したらキャンセル。ボタンは ConfirmDialogContent.vue が受け持つ
    this.dom.confirmDialog?.addEventListener("click", (event) => {
      if (event.target instanceof HTMLElement && event.target.dataset.dialogDismiss) {
        event.preventDefault();
        this.finishConfirm(false);
      }
    });
  }

  /**
   * 直近操作したサブタブ情報をlocalStorageから復元し、UIへ反映します。
   */
  applyPreferredSubTab() {
    const preferredSubTab = Questions.loadPreferredSubTab();
    if (preferredSubTab && preferredSubTab !== this.state.currentSubTab) {
      Questions.switchSubTab(this, preferredSubTab);
    } else {
      Questions.updateScheduleContext(this, { onlyIfChanged: true });
      this.channelManager.refreshChannelSubscriptions();
      Questions.renderQuestions(this);
    }
  }

  /**
   * 確認ダイアログを開き、フォーカスを初期ボタンへ移動します。
   */
  openConfirmDialog() {
    const dialog = this.dom.confirmDialog;
    if (!dialog) return;
    dialog.removeAttribute("hidden");
    this.confirmState.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.confirmState.keydownHandler = (event) => {
      // 入力欄にいる間は、Esc 以外の1文字のキーは文字の入力として扱う
      const isInputFocused = isTypingInField();
      
      // ESCキーは常に有効（フルスクリーン解除などで使用されるため）
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.finishConfirm(false);
        return;
      }
      
      // 入力欄にフォーカスがある場合は、単キーボードショートカットを無効化
      if (isInputFocused && !event.ctrlKey && !event.metaKey && !event.altKey) {
        return;
      }
      
      // N で確認ダイアログをキャンセル（ESCはフルスクリーン解除で使用されるため、Chromeのショートカットと競合しないようにNを使用）
      if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.finishConfirm(false);
      }
    };
    document.addEventListener("keydown", this.confirmState.keydownHandler, true);
    const focusTarget = dialog.querySelector("[id$='confirm-accept-button']") || dialog.querySelector("button");
    if (focusTarget instanceof HTMLElement) {
      requestAnimationFrame(() => focusTarget.focus());
    }
  }

  /**
   * 確認ダイアログを閉じて結果を呼び出し元へ返します。
   * @param {boolean} result
   */
  finishConfirm(result) {
    const dialog = this.dom.confirmDialog;
    if (!dialog) return;
    if (!dialog.hasAttribute("hidden")) {
      dialog.setAttribute("hidden", "");
    }
    if (this.confirmState.keydownHandler) {
      document.removeEventListener("keydown", this.confirmState.keydownHandler, true);
      this.confirmState.keydownHandler = null;
    }
    const resolver = this.confirmState.resolver;
    this.confirmState.resolver = null;
    const toFocus = this.confirmState.lastFocused;
    this.confirmState.lastFocused = null;
    if (toFocus && typeof toFocus.focus === "function") {
      requestAnimationFrame(() => toFocus.focus());
    }
    if (typeof resolver === "function") {
      resolver(result);
    }
  }

  async confirmAction({
    title = "確認",
    description = "",
    confirmLabel = "実行する",
    cancelLabel = "キャンセル",
    tone = "danger"
  } = {}) {
    if (!this.dom.confirmDialog) {
      return false;
    }
    if (this.confirmState.resolver) {
      this.finishConfirm(false);
    }
    // 中身は ConfirmDialogContent.vue が描く
    applyConfirmOptions(this.confirmDialogState, { title, description, confirmLabel, cancelLabel, tone });
    this.openConfirmDialog();
    return await new Promise((resolve) => {
      this.confirmState.resolver = resolve;
    });
  }

  /**
   * テロップ送出状態のFirebaseノードを監視し、UI更新に必要なハンドラを登録します。
   */
  attachRenderMonitor() {
    this.currentRenderPath = null;
    this.channelManager.refreshChannelSubscriptions();
  }




  /**
   * すべてのリアルタイム購読とpresence関連のリソースを破棄します。
   */
  cleanupRealtime() {
    this.questionSource.stop();
    this.displayMonitor.stop();
    if (this.questionStatusUnsubscribe) {
      this.questionStatusUnsubscribe();
      this.questionStatusUnsubscribe = null;
    }
    if (this.updateTriggerUnsubscribe) {
      this.updateTriggerUnsubscribe();
      this.updateTriggerUnsubscribe = null;
    }
    if (this.eventsUnsubscribe) {
      this.eventsUnsubscribe();
      this.eventsUnsubscribe = null;
    }
    if (this.schedulesUnsubscribe) {
      this.schedulesUnsubscribe();
      this.schedulesUnsubscribe = null;
    }
    Dictionary.stopDictionaryListener(this);
    Pickup.stopPickupListener(this);
    SideTelop.stopSideTelopListener(this);
    if (this.renderTicker) {
      clearInterval(this.renderTicker);
      this.renderTicker = null;
    }
    if (this.logsUpdateTimer) {
      clearTimeout(this.logsUpdateTimer);
      this.logsUpdateTimer = null;
    }
    this.presenceManager.stopSubscription();
    resetOperatorState();
    this.contextManager.resetPageContextSelection();
    this.contextManager.applyContextToState();
    // 帯の絞り込みと全選択を、初めの状態に戻す
    telopControlsState.subTab = "all";
    telopControlsState.genre = "";
    setAllChecked(false);
    this.viewRefresh?.request();
    Logs.clearLogs();
    this.dictionaryData = [];
    this.dictionaryEntries = [];
    Dictionary.clearDictionaryList(this);
    this.dictionaryLoaded = false;
    this.pickupEntries = [];
    this.pickupLoaded = false;
    this.pickupActiveFilter = "all";
    Pickup.applyInitialPickupState(this);
    this.dictionaryLoaderCompleted = false;
    this.pickupLoaderCompleted = false;
    this.logsLoaded = false;
    this.logsLoaderHasData = false;
    this.logsLoaderMonitorReady = false;
    this.logsLoaderCompleted = false;
    if (typeof Dictionary.resetDictionaryLoader === "function") {
      Dictionary.resetDictionaryLoader(this);
    }
    if (typeof Pickup.resetPickupLoader === "function") {
      Pickup.resetPickupLoader(this);
    }
    if (typeof Logs.resetLogsLoader === "function") {
      Logs.resetLogsLoader(this);
    }
    Questions.updateScheduleContext(this, { onlyIfChanged: true });
  }



  /**
   * 質問状態ノードの購読を開始し、ステータスの変化を反映します。
   * 現在のイベントIDのquestionStatusを監視します（通常質問もPick Up Questionも同じパス）。
   */
  startQuestionStatusStream() {
    if (this.questionStatusUnsubscribe) this.questionStatusUnsubscribe();
    this.questionStatusUnsubscribe = null;
    const eventId = (this.state?.activeEventId || "");
    if (!eventId) {
      questionSources.statusEvent = null;
      return;
    }
    // 前のイベントの状態を残さない
    questionSources.statusEvent = null;

    // 状態は questionStatus/{eventId}/{scheduleId}/{uid} に置かれる。イベント全体を購読し、
    // 質問ごとにどの日程の状態を使うかは一覧を作るとき（buildQuestionList）に決める
    const eventStatusRef = ref(database, questionStatusEventPath(eventId));
    this.questionStatusUnsubscribe = onValue(eventStatusRef, (snapshot) => {
      if ((this.state?.activeEventId || "") !== eventId) {
        return;
      }
      questionSources.statusEvent = { eventId: normalizeEventId(eventId), branch: snapshot.val() || {} };
    });
  }






  /**
   * イベントと日程のメタデータに対するリアルタイム購読を開始します。
   */
  startScheduleMetadataStreams() {
    if (this.eventsUnsubscribe) this.eventsUnsubscribe();
    this.eventsUnsubscribe = onValue(questionIntakeEventsRef, (snapshot) => {
      questionSources.eventsBranch = snapshot.val() || {};
    });
    if (this.schedulesUnsubscribe) this.schedulesUnsubscribe();
    this.schedulesUnsubscribe = onValue(questionIntakeSchedulesRef, (snapshot) => {
      questionSources.schedulesBranch = snapshot.val() || {};
    });
  }

}
