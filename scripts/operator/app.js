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
import { gasApi } from "../../src/services/gas-api.js";
import { showToast } from "../../src/operator/toast-state.js";
import { setAllChecked } from "../../src/operator/question-list-state.js";
import { DisplayMonitor } from "./display-monitor.js";
import * as Questions from "./questions.js";
import { openDictionaryAddDialog, refreshDictionary, enabledDictionaryEntries } from "../../src/operator/dictionary.js";
import { stopLogs } from "../../src/operator/logs.js";
import * as Display from "./display.js";
import * as UIHelpers from "./ui-helpers.js";
import { openPickupAddDialog, refreshPickupQuestions, handlePickupLoadError, resetPickup } from "../../src/operator/pickup.js";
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
import { watch } from "vue";

// ============================================================================
// 状態管理
// ============================================================================

/** HTML に置いたボタンと、押したときに呼ぶ処理（パネルのファイルの関数。第1引数は app） */
const DOM_EVENT_BINDINGS = [
  { element: "fetchDictionaryButton", type: "click", handler: () => void refreshDictionary() },
  { element: "dictionaryOpenAddButton", type: "click", handler: () => openDictionaryAddDialog() },
  { element: "pickupOpenAddButton", type: "click", handler: () => openPickupAddDialog() },
  { element: "pickupRefreshButton", type: "click", handler: () => void refreshPickupQuestions() },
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
    // GAS の窓口（events の画面と同じもの）
    this.api = gasApi;
    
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
      // Pick Up のパネルも、この購読の結果を使う（届いたらすぐ入れる。質問の一覧はまとめて onChange）
      onPickup: (pickup) => {
        questionSources.questions = { ...questionSources.questions, pickup };
        questionSources.pickupLoaded = true;
      },
      onPickupError: (error) => handlePickupLoadError(error)
    });
    this.displayMonitor = new DisplayMonitor(this);
    this.renderUnsubscribe = null;
    this.currentRenderPath = null;
    this.eventsUnsubscribe = null;
    this.schedulesUnsubscribe = null;
    this.preflightContext = null;

    this.toast = showToast;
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
    // 質問の一覧（operator-state.js で computed で求める）が変わったら、日程の文脈・送出の購読・一覧を合わせる
    watch(
      () => operatorState.allQuestions,
      () => {
        Questions.updateScheduleContext(this, { onlyIfChanged: true });
        this.channelManager.refreshChannelSubscriptions();
        Questions.renderQuestions(this);
      }
    );
    // ルビ辞書が変わったら、送出中の表示のルビを付け直す
    watch(enabledDictionaryEntries, () => Display.refreshRenderSummary(this));
    // 日程の情報が変わったら、ディスプレイとの日程の食い違いを判定し直す
    watch(() => operatorState.scheduleMetadata, () => this.channelManager.evaluateScheduleConflict());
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
    if (this.eventsUnsubscribe) {
      this.eventsUnsubscribe();
      this.eventsUnsubscribe = null;
    }
    if (this.schedulesUnsubscribe) {
      this.schedulesUnsubscribe();
      this.schedulesUnsubscribe = null;
    }
    if (this.renderTicker) {
      clearInterval(this.renderTicker);
      this.renderTicker = null;
    }
    this.presenceManager.stopSubscription();
    resetOperatorState();
    this.contextManager.resetPageContextSelection();
    this.contextManager.applyContextToState();
    // 帯の絞り込みと全選択を、初めの状態に戻す
    telopControlsState.subTab = "all";
    telopControlsState.genre = "";
    setAllChecked(false);
    // 操作ログの見張りを止め、取ったログを空にする
    stopLogs();
    // Pick Up の選択・絞り込み・ダイアログを初めに戻す（一覧は購読のデータから求めるので、上で空になっている）
    resetPickup();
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
    // 質問ごとにどの日程の状態を使うかは一覧を作るとき（operator-state.js の allQuestions）に決める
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
