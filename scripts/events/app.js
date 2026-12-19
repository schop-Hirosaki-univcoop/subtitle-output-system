// app.js: イベント管理フローの中核ロジックを担い、Firebaseとの同期と画面遷移制御をまとめます。
// イベント・日程の読み書きは src/services/events-data.js・schedules-data.js にあります。
import { queryDom } from "./dom.js";
import {
  database,
  ref,
  set,
  push,
  auth,
  onAuthStateChanged,
  serverTimestamp,
  onValue,
  get,
  getGlApplicationsRef,
  getGlEventConfigRef,
  glIntakeFacultyCatalogRef
} from "../shared/firebase/client.js";
import { createApiClient } from "../operator/api-client.js";
import { normalizeKey } from "../shared/admin-utils.js";
import { shellState, isScheduleSelectionCommitted } from "../../src/events/shell-state.js";
import { watch } from "vue";
import { createSchedule, updateSchedule, deleteSchedule } from "../../src/services/schedules-data.js";
import { resolveScheduleFormValues } from "../../src/lib/schedule-form.js";
import { fetchEventList, createEvent, renameEvent, deleteEvent } from "../../src/services/events-data.js";
import { eventDialogState, prepareEventDialog } from "../../src/events/event-dialog-state.js";
import { dialogState, openDialog as openDialogState, closeDialog as closeDialogState } from "../../src/events/dialog-state.js";
import { selectionState, selectedEvent, selectedSchedule, activePanel } from "../../src/events/selection-state.js";
import { eventsPanelState } from "../../src/events/events-panel-state.js";
import { schedulesPanelState } from "../../src/events/schedules-panel-state.js";
import { showFlowAlert, clearFlowAlert } from "../../src/events/flow-alert.js";
import { authState } from "../../src/events/auth-state.js";
import { startEventsAuthSession, ensureEventsAdmin, signOutQuietly } from "../../src/services/events-auth.js";
import { fetchIsRegisteredInternalStaff } from "../../src/services/internal-staff.js";
import { isPermissionError } from "../../src/lib/auth-session.js";
import { selectionIds, toggleSelection } from "../../src/events/list-selection.js";
import { LoadingTracker } from "./loading-tracker.js";
import { logError } from "./helpers.js";
import { ensureString } from "../shared/text.js";
import { normalizeFacultyList } from "./tools/gl-faculty-utils.js";
import {
  scheduleDialogState,
  prepareScheduleDialog,
  collectLocationOptions,
  normalizeDateInputValue,
  formatDateKey
} from "../../src/events/schedule-dialog-state.js";
import {
  internalStaffRegistrationState,
  prepareInternalStaffRegistration,
  buildInternalStaffRegistration
} from "../../src/events/internal-staff-registration-state.js";
import { normalizeScheduleId } from "../shared/channel-paths.js";
import { displayKeyPath } from "../shared/rtdb-paths.js";
import { generateDisplayKey, isDisplayKey, buildDisplayUrl } from "../shared/display-key.js";
import { createConfirmDialogState, applyConfirmOptions } from "../../src/shared/confirm-dialog-state.js";
import { goToLogin } from "../shared/routes.js";
import { PANEL_CONFIG } from "./config.js";
import { ToolCoordinator } from "./tool-coordinator.js";
import { EventChat } from "./panels/chat-panel.js";
import { EventStateManager } from "./managers/state-manager.js";
import { EventNavigationManager } from "./managers/navigation-manager.js";
import { EventUIRenderer } from "./managers/ui-renderer.js";
import { EventFirebaseManager } from "./managers/firebase-manager.js";
import { EventScheduleConflictManager } from "./managers/schedule-conflict-manager.js";
import { EventKeyboardManager } from "./managers/keyboard-manager.js";
import { EventChatReadManager } from "./managers/chat-read-manager.js";
import { EventLayoutManager } from "./managers/layout-manager.js";
import { EventPrintManager } from "./managers/print-manager.js";
import { EventFullscreenManager } from "./managers/fullscreen-manager.js";
import { appendAuthDebugLog, replayAuthDebugLog } from "../shared/auth-debug-log.js";
import { GAS_ACTIONS } from "../shared/gas-actions.js";

function extractTimePart(value) {
  const text = ensureString(value).trim();
  if (!text) {
    return "";
  }
  const match = text.match(/(\d{2}:\d{2})/);
  return match ? match[1] : "";
}

export class EventAdminApp {
  // 画面遷移（stage・パネル）の正本は EventNavigationManager、ログイン状態の正本は src/events/auth-state.js に置く。
  // app は getter / setter で同じ値を読み書きする（書き写しはしない）。
  /** 進み具合（開いているパネルから求める） */
  get stage() {
    return this.navigationManager.stage;
  }

  get activePanel() {
    return this.navigationManager.activePanel;
  }

  set activePanel(value) {
    this.navigationManager.activePanel = value;
  }

  get pendingNavigationTarget() {
    return this.navigationManager.pendingNavigationTarget;
  }

  set pendingNavigationTarget(value) {
    this.navigationManager.pendingNavigationTarget = value;
  }

  /** イベントを確定したか（src/events/selection-state.js） */
  get eventSelectionCommitted() {
    return selectionState.eventCommitted;
  }

  set eventSelectionCommitted(value) {
    selectionState.eventCommitted = Boolean(value);
  }

  /** テロップ操作に使うと確定した日程（src/events/selection-state.js） */
  get hostCommittedScheduleId() {
    return selectionState.committedScheduleId;
  }

  set hostCommittedScheduleId(value) {
    selectionState.committedScheduleId = ensureString(value);
  }

  get hostCommittedScheduleLabel() {
    return selectionState.committedScheduleLabel;
  }

  set hostCommittedScheduleLabel(value) {
    selectionState.committedScheduleLabel = ensureString(value);
  }

  /** 日程を確定しているか（確定した日程と選んでいる日程から求める。別に持たない） */
  get scheduleSelectionCommitted() {
    return isScheduleSelectionCommitted(this.hostCommittedScheduleId, this.selectedScheduleId);
  }

  /** 開いているダイアログの要素（src/events/dialog-state.js。無ければ null） */
  get activeDialog() {
    return dialogState.activeId ? document.getElementById(dialogState.activeId) : null;
  }

  /** ログインしている人（src/events/auth-state.js。書き換えるのは src/services/events-auth.js だけ） */
  get currentUser() {
    return authState.user;
  }

  // 選んでいるものの正本は src/events/selection-state.js。app.stateManager が窓口になる。
  // app は getter / setter で同じ値を読み書きする（書き写しはしない）。
  get events() {
    return this.stateManager.events;
  }

  set events(value) {
    this.stateManager.events = value;
  }

  get selectedEventId() {
    return this.stateManager.selectedEventId;
  }

  set selectedEventId(value) {
    this.stateManager.selectedEventId = value;
  }

  get eventBatchSet() {
    return this.stateManager.eventBatchSet;
  }

  set eventBatchSet(value) {
    this.stateManager.eventBatchSet = value;
  }

  /** 選んでいるイベントの日程の一覧（イベントの一覧から求める。書き換えない） */
  get schedules() {
    return this.stateManager.schedules;
  }

  get selectedScheduleId() {
    return this.stateManager.selectedScheduleId;
  }

  set selectedScheduleId(value) {
    this.stateManager.selectedScheduleId = value;
  }

  get scheduleBatchSet() {
    return this.stateManager.scheduleBatchSet;
  }

  set scheduleBatchSet(value) {
    this.stateManager.scheduleBatchSet = value;
  }

  constructor() {
    this.dom = queryDom();
    this.api = createApiClient(auth, onAuthStateChanged);
    this.auth = auth; // Firebase auth サービスをインスタンスにアタッチ（後方互換性のため保持）
    this.scheduleLocationHistory = new Set();
    this.lastScheduleLocation = "";
    this.lastScheduleStartTime = "";
    this.lastScheduleEndTime = "";
    this.confirmResolver = null;
    this.confirmDialogState = createConfirmDialogState();
    this.redirectingToIndex = false;
    this.fullscreen = new EventFullscreenManager(this);
    this.eventsLoadingTracker = new LoadingTracker({
      onChange: (state) => this.applyEventsLoadingState(state)
    });
    this.scheduleLoadingTracker = new LoadingTracker({
      onChange: (state) => this.applyScheduleLoadingState(state)
    });
    this.keyboardManager = new EventKeyboardManager(this);
    this.cleanup = this.cleanup.bind(this);
    this.eventCountNote = "";
    this.chat = new EventChat(this);
    // ログインの見張りを止める関数（init で始める）
    this.stopAuthSession = null;
    // チャットの購読を始めた利用者（startChatForUser）
    this.chatStartedForUser = null;
    // 状態管理を初期化
    this.stateManager = new EventStateManager(this);
    // 画面遷移制御を初期化
    this.navigationManager = new EventNavigationManager(this);
    // UI描画を初期化
    this.uiRenderer = new EventUIRenderer(this);
    // メタノートを適用（uiRenderer初期化後）
    this.uiRenderer.applyMetaNote();
    // Firebase操作を初期化
    this.firebaseManager = new EventFirebaseManager(this);
    // 日程の競合処理（ディスプレイの割り当てを正解として判定する）を初期化
    this.scheduleConflictManager = new EventScheduleConflictManager(this);
    // auth のアタッチ後に ToolCoordinator を初期化する
    this.tools = new ToolCoordinator(this);
    // イベント管理パネルを初期化
    this.backupInFlight = false;
    this.restoreInFlight = false;
    this.displayUrlCopyTimer = 0;
    this.print = new EventPrintManager(this);
    // EventFirebaseManager に移行（プロパティはfirebaseManagerの初期化後に同期済み）
    // 後方互換性のため、app.jsでもプロパティを保持（firebaseManagerから同期）
    this.scheduleConsensusToastTimer = 0;
    this.internalStaffRegistrationCatalogUnsubscribe = null;
    this.chatReads = new EventChatReadManager(this);
    this.layout = new EventLayoutManager(this);
    // パネルを切り替えたとき：GL リストは開いているときだけ読み込んで描く。チャットの高さはパネルの高さに合わせる
    watch(activePanel, (panel) => {
      this.tools.gl.setPanelActive(panel === "gl");
      this.layout.updateChatHeight();
    });
    
    // 内部スタッフ登録モーダル用の学部カタログを初期化
    this.initInternalStaffRegistrationCatalog();
    
    appendAuthDebugLog("events:app-constructed", {
      hasCurrentUser: Boolean(this.currentUser)
    });
  }

  init() {
    replayAuthDebugLog({ label: "[auth-debug] existing log (events)", clear: false });
    appendAuthDebugLog("events:init", {
      hasCurrentUser: Boolean(auth?.currentUser)
    });
    this.bindEvents();
    this.print.setup();
    this.applyEventsLoadingState();
    this.applyScheduleLoadingState();
    this.uiRenderer.applyMetaNote();
    this.chat.init();
    this.uiRenderer.refreshChatIndicators();
    this.layout.observe();
    this.stopAuthSession = startEventsAuthSession({
      onSignedIn: (user) => this.handleSignedIn(user),
      onSignedOut: (options) => this.handleSignedOut(options),
      onGiveUp: () => this.showLoggedOutState(),
      onError: (error) => {
        logError("Failed to handle event admin auth state", error);
        this.showAlert(error?.message || "初期化に失敗しました。時間をおいて再度お試しください。");
      }
    });
    this.layout.syncPanelAccessibility();
    // flow-stage-panelsをフォーカス可能にする
    if (this.dom.flowStagePanels) {
      this.dom.flowStagePanels.setAttribute("tabindex", "0");
      this.dom.flowStagePanels.setAttribute("role", "region");
      this.dom.flowStagePanels.setAttribute("aria-label", "メインパネル");
    }
    // 右サイドテロップ操作パネルをフォーカス可能にする
    const sideTelopPanel = document.getElementById("side-telop-panel");
    if (sideTelopPanel) {
      sideTelopPanel.setAttribute("tabindex", "0");
      sideTelopPanel.setAttribute("role", "region");
      sideTelopPanel.setAttribute("aria-label", "右サイドテロップ操作");
    }
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", this.cleanup, { once: true });
    }
  }

  resetFlowState() {
    // EventStateManager の状態をリセット
    this.stateManager.resetState();
    
    // EventNavigationManager の状態をリセット
    this.navigationManager.resetState();
    // app の状態を EventNavigationManager と同期
    this.eventsLoadingTracker.reset();
    this.scheduleLoadingTracker.reset();
    this.clearOperatorPresenceState();
    this.eventCountNote = "";
    this.tools.resetFlowState();
    this.chatReads.reset();
    this.uiRenderer.applyMetaNote();
    this.applyEventsLoadingState();
    this.applyScheduleLoadingState();
    this.renderEvents();
    this.renderScheduleList();
    this.uiRenderer.refreshChatIndicators();
    this.applyBackupRestoreState();
  }

  bindEvents() {
    // イベントの管理パネルのボタンと一覧は Vue（EventsPanel.vue）。押したときの処理は src/events/mount.js から呼ぶ

    // GL リストの印刷のボタンは Vue（GlApplications.vue）。押したときの処理は src/events/mount.js から呼ぶ

    // バックアップ・復元・フルスクリーンのボタンは Vue（HeaderActions.vue）。ここでは状態だけを最初に合わせる
    this.fullscreen.bind();

    (this.dom.navigationButtons || []).forEach((button) => {
      button.addEventListener("click", () => {
        if (button.disabled) {
          return;
        }
        const target = button.dataset.flowNavTarget || "";
        if (!target) {
          return;
        }
        void this.handleFlowNavigation(target, { sourceButton: button });
      });
    });

    this.bindDialogDismiss(this.dom.confirmDialog);
    this.bindDialogDismiss(this.dom.scheduleConflictDialog);
    this.bindDialogDismiss(this.dom.fullscreenPromptDialog);
    // 内部スタッフ登録モーダルは必須登録のため、バックドロップクリックで閉じない
    // this.bindDialogDismiss(this.dom.internalStaffRegistrationDialog);
    

    // 日程の管理パネルのボタンと一覧は Vue（SchedulesPanel.vue）。押したときの処理は src/events/mount.js から呼ぶ

    this.layout.bind();

    if (this.dom.chatContainer) {
      this.dom.chatContainer.addEventListener("pointerdown", this.chatReads.handleInteraction);
      this.dom.chatContainer.addEventListener("focusin", this.chatReads.handleInteraction);
    }

    if (typeof document !== "undefined") {
      document.addEventListener("keydown", this.keyboardManager.handle, true);
    }
  }

  /**
   * ログインしていない（src/services/events-auth.js から呼ばれる）。
   * @param {{ wasSignedIn: boolean }} options wasSignedIn：このページでログインしていた（ログアウトした）。ログイン画面へ戻す
   */
  handleSignedOut({ wasSignedIn }) {
    this.chatStartedForUser = null;
    this.chat.handleAuthChange(null);
    this.chatReads.startListener(null);
    this.fullscreen.promptShown = false;
    this.firebaseManager.clearHostPresence();
    this.events = [];
    this.renderEvents();
    this.stateManager.notifyEventListeners();
    this.stateManager.notifySelectionListeners("host");
    this.clearAlert();
    if (wasSignedIn) {
      appendAuthDebugLog("events:handle-auth-state:signed-out");
      this.showLoggedOutState();
    }
  }

  /**
   * ログインしている（src/services/events-auth.js から呼ばれる）。管理者かを確かめ、イベントを読み込む。
   * 管理者でなければ知らせてログアウトする。
   * @param {import("firebase/auth").User} user
   */
  async handleSignedIn(user) {
    this.clearAlert();
    this.fullscreen.promptOnLogin();
    try {
      this.eventsLoadingTracker.begin("権限を確認しています…");
      await ensureEventsAdmin(this.api, user);
      this.startChatForUser(user);
      this.eventsLoadingTracker.updateMessage("イベント情報を読み込んでいます…");
      await this.loadEvents();
      this.tools.preloadOperatorGlobals();
    } catch (error) {
      logError("Event admin initialization failed", error);
      if (isPermissionError(error)) {
        this.showAlert((error instanceof Error && error.message) || "アクセス権限がありません。管理者に確認してください。");
        await signOutQuietly();
        return;
      }
      this.showAlert(
        (error instanceof Error && error.message) || "イベント情報の読み込みに失敗しました。時間をおいて再度お試しください。"
      );
      // 権限の確認が一時的に失敗しただけなら、以前のログインで管理者になっていれば読める
      this.startChatForUser(user);
    } finally {
      this.eventsLoadingTracker.end();
      this.clearLoadingIndicators();
      this.firebaseManager.syncHostPresence("auth-refresh");
    }
  }

  /**
   * ログインしている人のチャットとその既読の購読を始めます。
   * チャットはオペレーター（admins）だけが読めるため、管理者の確認（ensureAdmin）が済んでから呼ぶ。
   * 先に購読すると、初めてログインした人は権限エラーのまま読めない（B17）。
   * 同じ人で2回呼んでも、購読は1つだけ。途中で別の人に変わっていたら何もしない。
   * @param {import("firebase/auth").User} user
   */
  startChatForUser(user) {
    if (!user || this.currentUser !== user || this.chatStartedForUser === user) {
      return;
    }
    this.chatStartedForUser = user;
    this.chat.handleAuthChange(user);
    this.chatReads.startListener(user);
  }

  applyBackupRestoreState() {
    shellState.header.backupBusy = Boolean(this.backupInFlight);
    shellState.header.restoreBusy = Boolean(this.restoreInFlight);
  }

  formatBackupTimestamp(value) {
    if (!value) {
      return "";
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      return String(value);
    }
    try {
      return date.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
    } catch (error) {
      console.warn("Failed to format backup timestamp", error);
      return date.toISOString();
    }
  }

  async handleBackupClick() {
    if (this.backupInFlight || this.restoreInFlight) {
      return;
    }
    this.backupInFlight = true;
    this.applyBackupRestoreState();
    try {
      const result = await this.api.apiPost({ action: GAS_ACTIONS.BACKUP_REALTIME_DATABASE });
      const timestamp = this.formatBackupTimestamp(result?.timestamp);
      const message = timestamp
        ? `最新のバックアップを作成しました（${timestamp}）。`
        : "最新のバックアップを作成しました。";
      this.showAlert(message, { tone: "success" });
    } catch (error) {
      logError("Failed to backup realtime database", error);
      const detail = error && typeof error === "object" && "message" in error ? error.message : "";
      const fallback = "バックアップに失敗しました。時間をおいて再度お試しください。";
      this.showAlert(detail ? `バックアップに失敗しました: ${detail}` : fallback);
    } finally {
      this.backupInFlight = false;
      this.applyBackupRestoreState();
    }
  }

  async handleRestoreClick() {
    if (this.backupInFlight || this.restoreInFlight) {
      return;
    }
    const confirmed = await this.confirm({
      title: "バックアップを復元",
      description: "最新のバックアップでRealtime Databaseを上書きします。現在のデータは失われますがよろしいですか？",
      confirmLabel: "復元する",
      cancelLabel: "キャンセル",
      tone: "danger"
    });
    if (!confirmed) {
      return;
    }
    this.restoreInFlight = true;
    this.applyBackupRestoreState();
    try {
      const result = await this.api.apiPost({ action: GAS_ACTIONS.RESTORE_REALTIME_DATABASE });
      const timestamp = this.formatBackupTimestamp(result?.timestamp);
      const message = timestamp
        ? `バックアップ（${timestamp}）を復元しました。`
        : "バックアップを復元しました。";
      this.showAlert(message, { tone: "success" });
      await this.loadEvents();
    } catch (error) {
      logError("Failed to restore realtime database", error);
      const detail = error && typeof error === "object" && "message" in error ? error.message : "";
      const fallback = "復元に失敗しました。時間をおいて再度お試しください。";
      this.showAlert(detail ? `復元に失敗しました: ${detail}` : fallback);
    } finally {
      this.restoreInFlight = false;
      this.applyBackupRestoreState();
    }
  }


  showLoggedOutState() {
    if (this.redirectingToIndex) {
      return;
    }
    appendAuthDebugLog("events:redirect:login");
    this.resetFlowState();
    this.eventsLoadingTracker.end();
    if (typeof window !== "undefined") {
      this.redirectingToIndex = true;
      goToLogin();
    }
  }




  applyEventsLoadingState(state = this.eventsLoadingTracker.getState()) {
    const { active, message } = state;
    eventsPanelState.loading.active = Boolean(active);
    eventsPanelState.loading.message = active ? message || "" : "";
  }

  clearAlert() {
    clearFlowAlert();
  }

  /**
   * イベント・日程のパネルの上に知らせを出します（開いているほうで見える）。
   * @param {string} message
   * @param {{ tone?: "error" | "success" | "warning" }} [options] 種類。成功は緑、注意（一部だけ失敗など）は黄、エラーは赤
   */
  showAlert(message, { tone = "error" } = {}) {
    showFlowAlert(message, tone);
  }


  async loadEvents() {
    const normalized = await fetchEventList();
    this.events = normalized;

    const previousEventId = this.selectedEventId;
    const previousScheduleId = this.selectedScheduleId;


    // scheduleLocationHistory を更新
    const locationHistory = new Set();
    normalized.forEach((event) => {
      if (!Array.isArray(event?.schedules)) {
        return;
      }
      event.schedules.forEach((schedule) => {
        const location = ensureString(schedule?.location).trim();
        if (location) {
          locationHistory.add(location);
        }
      });
    });
    this.scheduleLocationHistory = locationHistory;
    this.tools.resetContext({ reason: "events-refreshed" });
    this.updateMetaNote();
    this.updateDocumentTitle();
    this.ensureSelectedEvent(previousEventId);
    // 選択中のイベント・日程が一覧から消えた場合も含め、表示と購読を選択に合わせる
    this.refreshSelectionViews({ preferredScheduleId: previousScheduleId });

    if (this.stage === "tabs") {
      const activeConfig = PANEL_CONFIG[this.activePanel] || PANEL_CONFIG.events;
      if (activeConfig.requireSchedule && this.selectedEventId && this.selectedScheduleId) {
        this.tools
          .syncEmbeddedTools({ reason: "events-refreshed" })
          .catch((error) => logError("Failed to sync tools after refresh", error));
      }
    }

    const eventChanged = previousEventId !== this.selectedEventId;
    const scheduleChanged = previousScheduleId !== this.selectedScheduleId;
    if (eventChanged || scheduleChanged) {
      this.stateManager.notifySelectionListeners("host");
    }
    this.stateManager.notifyEventListeners();
    this.firebaseManager.syncHostPresence(
      eventChanged ? "event-change" : scheduleChanged ? "schedule-change" : "events-sync"
    );

    return this.events;
  }

  renderEvents() {
    // 一覧は Vue（EventsPanel.vue）が描く。読み込みが済んだので、空なら「まだ登録されていません」を出してよい
    eventsPanelState.ready = true;
  }


  async refreshEvents() {
    if (eventsPanelState.refreshing || !eventsPanelState.canRefresh) return;
    eventsPanelState.refreshing = true;
    try {
      this.eventsLoadingTracker.begin("イベント情報を再読み込みしています…");
      await this.loadEvents();
    } catch (error) {
      logError("Failed to refresh events", error);
      this.showAlert(error?.message || "イベントの再読み込みに失敗しました。");
    } finally {
      this.eventsLoadingTracker.end();
      eventsPanelState.refreshing = false;
    }
  }

  /** 一覧で行を押したとき・↑↓ で動かしたとき：そのイベントだけを選ぶ */
  selectOnlyEvent(eventId) {
    this.eventBatchSet = new Set();
    this.selectEvent(eventId);
  }

  /** チェック・Ctrl/⌘+クリック・Space：選択に足す／外す（list-selection.js） */
  toggleEventSelected(eventId, selected) {
    const next = toggleSelection({
      selectedId: this.selectedEventId,
      batch: this.eventBatchSet,
      id: eventId,
      checked: selected
    });
    this.eventBatchSet = new Set(next.batch);
    if (next.selectedId !== this.selectedEventId) {
      this.selectEvent(next.selectedId);
    }
  }

  /** 一覧で Enter を押したとき：そのイベントだけを選んで確定し、日程へ進む */
  confirmEventFromList(eventId) {
    this.selectOnlyEvent(eventId);
    const committed = this.confirmEventSelection({ reason: "event-confirm:keyboard" });
    if (committed) {
      void this.handleFlowNavigation("schedules");
    }
  }

  editSelectedEvent() {
    const selected = this.getSelectedEvent();
    if (selected) {
      this.openEventDialog({ mode: "edit", event: selected });
    }
  }

  deleteSelectedEvent() {
    const selected = this.getSelectedEvent();
    if (!selected) return;
    void this.deleteEventWithConfirm(selected).catch((error) => {
      logError("Failed to delete event", error);
      this.showAlert(error?.message || "イベントの削除に失敗しました。");
    });
  }

  /**
   * 一覧の外（パネル）にフォーカスがあるときの ↑↓ で、選択を1つ動かします。
   * @param {number} delta 1 なら下、-1 なら上
   */
  moveEventSelection(delta) {
    const ids = this.events.map((event) => event.id);
    if (!ids.length) return false;
    const index = ids.indexOf(this.selectedEventId);
    const nextIndex = index < 0 ? 0 : Math.min(ids.length - 1, Math.max(0, index + delta));
    const nextId = ids[nextIndex];
    this.selectOnlyEvent(nextId);
    requestAnimationFrame(() => document.getElementById(`flow-event-option-${nextId}`)?.focus());
    return true;
  }

  ensureSelectedEvent(preferredId = "") {
    const availableIds = new Set(this.events.map((event) => event.id));
    const desiredId = preferredId || this.selectedEventId;
    if (desiredId && availableIds.has(desiredId)) {
      this.selectedEventId = desiredId;
    } else {
      this.selectedEventId = "";
    }
  }

  getSelectedEvent() {
    return selectedEvent.value;
  }

  selectEvent(eventId) {
    const previous = this.selectedEventId;
    const normalized = ensureString(eventId);
    if (normalized && !this.events.some((event) => event.id === normalized)) {
      return;
    }

    this.selectedEventId = normalized;
    const changed = previous !== normalized;
    if (changed) {
      this.eventSelectionCommitted = false;
      this.firebaseManager.clearHostPresence();
    }
    if (changed) {
      this.tools.resetContext({ reason: "event-change" });
      this.setHostCommittedSchedule("", { reason: "event-change", sync: false, updateContext: false, force: true });
    }
    this.refreshSelectionViews();
    if (changed) {
      this.stateManager.notifySelectionListeners("host");
    }
  }

  /**
   * 選択中のイベント・日程から導かれる表示と購読を、まとめて今の状態に合わせます。
   * 選択が変わりうる経路（selectEvent・selectSchedule・loadEvents）は、すべてこれを呼びます。
   * 経路ごとに呼ぶ更新が違うと、ある経路だけ表示や購読が古いまま残るため（B15 など）。
   * @param {{ preferredScheduleId?: string }} [options] 日程の選択を保ちたいときの日程ID（loadEvents 用）
   */
  refreshSelectionViews({ preferredScheduleId = "" } = {}) {
    this.renderEvents();
    // 日程一覧・日程のまとめ・見出し・フローボタン・選択の注記・パネル・ツールの文脈・競合の表示を更新する
    this.updateScheduleStateFromSelection(preferredScheduleId);
    this.firebaseManager.syncOperatorPresenceSubscription();
    this.scheduleConflictManager.syncSubscription();
  }

  confirmEventSelection({ reason = "event-confirm" } = {}) {
    const eventId = this.selectedEventId;
    if (!eventId) {
      return false;
    }
    if (!this.eventSelectionCommitted) {
      this.eventSelectionCommitted = true;
      // 前と同じ中身でも、在席を必ず送り直す（比べているのは firebaseManager の署名）
      this.firebaseManager.hostPresenceLastSignature = "";
    }
    this.firebaseManager.syncHostPresence(reason);
    
    // イベント選択確定後に内部スタッフ登録チェック
    this.promptInternalStaffRegistration(eventId);
    
    return true;
  }

  ensureSelectedSchedule(preferredId = "") {
    const availableIds = new Set(this.schedules.map((schedule) => schedule.id));
    const desiredId = preferredId || this.selectedScheduleId;
    if (desiredId && availableIds.has(desiredId)) {
      this.selectedScheduleId = desiredId;
    } else {
      const previousScheduleId = this.selectedScheduleId;
      this.selectedScheduleId = "";
      this.tools.resetContext({ clearDataset: true });
      if (previousScheduleId && previousScheduleId === this.hostCommittedScheduleId) {
        this.setHostCommittedSchedule("", {
          reason: "schedule-unavailable",
          sync: true,
          updateContext: false,
          force: true
        });
      }
    }
  }

  getSelectedSchedule() {
    return selectedSchedule.value;
  }

  getCommittedSchedule() {
    if (!this.hostCommittedScheduleId) {
      return null;
    }
    return this.schedules.find((schedule) => schedule.id === this.hostCommittedScheduleId) || null;
  }


  /**
   * イベントのディスプレイの合言葉を返します。まだ無ければ作って保存します（オペレーターだけが読み書きできる）。
   * @returns {Promise<string>}
   */
  async ensureDisplayKey(eventId) {
    const keyRef = ref(database, displayKeyPath(eventId));
    const snapshot = await get(keyRef);
    const current = snapshot.exists() ? snapshot.val() : "";
    if (isDisplayKey(current)) {
      return current;
    }
    const created = generateDisplayKey();
    await set(keyRef, created);
    return created;
  }

  /** ディスプレイの URL（イベントと合言葉）。OBS のブラウザソースに貼る */
  async getDisplayUrlForEvent(eventId) {
    const normalized = ensureString(eventId);
    if (!normalized) {
      return "";
    }
    const key = await this.ensureDisplayKey(normalized);
    return buildDisplayUrl(new URL("display.html", window.location.href).toString(), normalized, key);
  }

  async handleDisplayUrlCopy() {
    if (this.displayUrlCopying) {
      return;
    }
    const eventId = this.selectedEventId;
    if (!eventId) {
      this.announceDisplayUrlCopy(false);
      return;
    }
    this.displayUrlCopying = true;
    let url = "";
    try {
      url = await this.getDisplayUrlForEvent(eventId);
    } catch (error) {
      logError("Failed to prepare display URL", error);
    }
    if (!url) {
      this.displayUrlCopying = false;
      this.announceDisplayUrlCopy(false);
      return;
    }
    let success = false;
    try {
      if (navigator?.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(url);
        success = true;
      }
    } catch (error) {
      console.warn("navigator.clipboard.writeText failed", error);
    }
    if (!success) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = url;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "absolute";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        success = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch (error) {
        console.warn("Fallback clipboard copy failed", error);
        success = false;
      }
    }
    this.announceDisplayUrlCopy(success, url);
    this.displayUrlCopying = false;
  }

  /**
   * 表示URLのコピーの結果を、サイドバーのボタン（Vue）に出します。3.2秒で元に戻します。
   */
  announceDisplayUrlCopy(success, url = "") {
    if (this.displayUrlCopyTimer) {
      clearTimeout(this.displayUrlCopyTimer);
      this.displayUrlCopyTimer = 0;
    }
    shellState.copyResult = success ? "success" : "error";
    shellState.copyResultMessage = success
      ? "ディスプレイURLをコピーしました。"
      : url
        ? `コピーに失敗しました。URL: ${url}`
        : "コピーに失敗しました。";
    this.displayUrlCopyTimer = window.setTimeout(() => {
      shellState.copyResult = "idle";
      shellState.copyResultMessage = "";
      this.displayUrlCopyTimer = 0;
    }, 3200);
  }


  navigateToTelopSchedule() {
    if (!this.selectedEventId) {
      this.navigationManager.showPanel("events");
      this.uiRenderer.revealEventSelectionCue();
      return;
    }

    const assignment = this.firebaseManager.getAssignedScheduleFromPresence();
    const committedId = this.hostCommittedScheduleId;
    let targetScheduleId = committedId;

    if (!targetScheduleId && assignment?.scheduleId) {
      const assignedSchedule = assignment.schedule || this.firebaseManager.findScheduleByIdOrAlias(assignment.scheduleId);
      if (assignedSchedule) {
        targetScheduleId = ensureString(assignedSchedule.id);
      }
    }

    if (!targetScheduleId) {
      const fallbackPanel = this.navigationManager.getOperatorPanelFallbackTarget({ preferSchedules: true });
      const normalizedTarget = fallbackPanel === "operator" ? "schedules" : fallbackPanel;
      this.navigationManager.showPanel(normalizedTarget);
      this.uiRenderer.revealScheduleSelectionCue();
      return;
    }

    const schedule = this.firebaseManager.findScheduleByIdOrAlias(targetScheduleId);
    if (!schedule) {
      const fallbackPanel = this.navigationManager.getOperatorPanelFallbackTarget({ preferSchedules: true });
      const normalizedTarget = fallbackPanel === "operator" ? "schedules" : fallbackPanel;
      this.navigationManager.showPanel(normalizedTarget);
      this.uiRenderer.revealScheduleSelectionCue();
      return;
    }

    if (schedule.id !== this.selectedScheduleId) {
      this.selectSchedule(schedule.id);
    }

    if (this.navigationManager.canActivatePanel("operator", PANEL_CONFIG.operator)) {
      this.navigationManager.showPanel("operator");
    }
  }






  selectSchedule(scheduleId) {
    const previous = this.selectedScheduleId;
    const normalized = ensureString(scheduleId);
    if (normalized && !this.schedules.some((schedule) => schedule.id === normalized)) {
      return;
    }

    this.selectedScheduleId = normalized;
    const changed = previous !== normalized;
    const selectedSchedule = this.getSelectedSchedule();
    this.rememberLastScheduleLocation(selectedSchedule?.location);
    this.rememberLastScheduleTimeRange(selectedSchedule?.startAt, selectedSchedule?.endAt);
    if (changed) {
      this.tools.resetContext({ reason: "schedule-change" });
    }
    this.refreshSelectionViews();
    if (changed) {
      this.stateManager.notifySelectionListeners("host");
    }
  }

  updateScheduleStateFromSelection(preferredScheduleId = "") {
    const event = this.getSelectedEvent();
    this.ensureSelectedSchedule(preferredScheduleId);
    const selectedSchedule = this.getSelectedSchedule();
    this.rememberLastScheduleLocation(selectedSchedule?.location);
    this.renderScheduleList();
    this.navigationManager.showPanel(this.activePanel);
    this.tools.prepareContextForSelection();
    this.scheduleConflictManager.refresh();
    if (this.eventSelectionCommitted) {
      this.firebaseManager.syncHostPresence("schedule-sync");
    }
  }

  renderScheduleList() {
    // 一覧は Vue（SchedulesPanel.vue）が描く。読み込みが済んだので、空なら「まだ登録されていません」を出してよい
    schedulesPanelState.ready = true;
  }


  async refreshSchedules() {
    if (schedulesPanelState.refreshing || !schedulesPanelState.canRefresh) return;
    schedulesPanelState.refreshing = true;
    try {
      this.scheduleLoadingTracker.begin("日程情報を再読み込みしています…");
      await this.reloadSchedules();
    } catch (error) {
      logError("Failed to refresh schedules", error);
      this.showAlert(error?.message || "日程の再読み込みに失敗しました。");
    } finally {
      this.scheduleLoadingTracker.end();
      schedulesPanelState.refreshing = false;
    }
  }

  /** 一覧で行を押したとき・↑↓ で動かしたとき：その日程だけを選ぶ */
  selectOnlySchedule(scheduleId) {
    this.scheduleBatchSet = new Set();
    this.selectSchedule(scheduleId);
  }

  /** チェック・Ctrl/⌘+クリック・Space：選択に足す／外す（list-selection.js） */
  toggleScheduleSelected(scheduleId, selected) {
    const next = toggleSelection({
      selectedId: this.selectedScheduleId,
      batch: this.scheduleBatchSet,
      id: scheduleId,
      checked: selected
    });
    this.scheduleBatchSet = new Set(next.batch);
    if (next.selectedId !== this.selectedScheduleId) {
      this.selectSchedule(next.selectedId);
    }
  }

  /** 一覧で Enter を押したとき：その日程だけを選んで、確定ボタンと同じように進む */
  confirmScheduleFromList(scheduleId) {
    this.selectOnlySchedule(scheduleId);
    if (!this.selectedScheduleId) return;
    void this.handleFlowNavigation("operator", { sourceButton: null, originPanel: "schedules" });
  }

  /**
   * 確認してから、日程と、その質問フォームのリンク・関連データを削除します。
   * @param {{ id: string, label?: string }} schedule
   */
  async deleteScheduleWithConfirm(schedule) {
    const label = schedule?.label || schedule?.id;
    const confirmed = await this.confirm({
      title: "日程の削除",
      description: `日程「${label}」と、質問フォームのリンクを削除します。よろしいですか？`,
      confirmLabel: "削除する",
      cancelLabel: "キャンセル",
      tone: "danger"
    });
    if (!confirmed) return;
    this.scheduleLoadingTracker.begin(`日程「${label}」を削除しています…`);
    try {
      const { cleanedUp } = await deleteSchedule(this.selectedEventId, schedule.id);
      if (!cleanedUp) {
        this.showAlert(
          `日程「${label}」を削除しました。表示用のデータや GL の割り当てなど、関連データの一部は削除できませんでした。`,
          { tone: "warning" }
        );
      }
      await this.loadEvents();
      this.selectSchedule("");
    } finally {
      this.scheduleLoadingTracker.end();
    }
  }

  editSelectedSchedule() {
    const selected = this.getSelectedSchedule();
    if (selected) {
      this.openScheduleDialog({ mode: "edit", schedule: selected });
    }
  }

  deleteSelectedSchedule() {
    const selected = this.getSelectedSchedule();
    if (!selected) return;
    void this.deleteScheduleWithConfirm(selected).catch((error) => {
      logError("Failed to delete schedule", error);
      this.showAlert(error?.message || "日程の削除に失敗しました。");
    });
  }

  /**
   * 一覧の外（パネル）にフォーカスがあるときの ↑↓ で、選択を1つ動かします（並びは画面と同じ日時順）。
   * @param {number} delta 1 なら下、-1 なら上
   */
  moveScheduleSelection(delta) {
    const ids = schedulesPanelState.items.map((item) => item.id);
    if (!ids.length) return false;
    const index = ids.indexOf(this.selectedScheduleId);
    const nextIndex = index < 0 ? 0 : Math.min(ids.length - 1, Math.max(0, index + delta));
    const nextId = ids[nextIndex];
    this.selectOnlySchedule(nextId);
    requestAnimationFrame(() => document.getElementById(`flow-schedule-option-${nextId}`)?.focus());
    return true;
  }



  async handleEventBatchDelete() {
    // 選ばれているものすべて（選択中も含む）
    const batchIds = selectionIds(this.selectedEventId, this.eventBatchSet);
    if (batchIds.length < 2) {
      return;
    }
    const events = batchIds.map((id) => this.events.find((e) => e.id === id)).filter(Boolean);
    if (!events.length) {
      return;
    }
    const confirmed = await this.confirm({
      title: "選択したイベントを削除",
      description: `${events.length}件のイベントを削除します。よろしいですか？`,
      confirmLabel: "削除する",
      cancelLabel: "キャンセル"
    });
    if (!confirmed) {
      return;
    }
    this.eventBatchSet = new Set();
    // 選択中のイベントが削除対象でも、ここでは選択を外さない。削除後の loadEvents が、
    // 一覧から消えたことを「選択の変更」として扱い、通知と購読の切り替えまで行うため
    // （先に外すと、loadEvents が変更に気づかず、通知と購読の切り替えが抜けていた）
    // 確認は上でまとめて済ませたので、各削除では確認せず、1件ずつ順番に削除する
    // （並列に確認ダイアログを開くと、後のダイアログが前のダイアログをキャンセル扱いで閉じてしまう）
    const failures = [];
    this.eventsLoadingTracker.begin(`${events.length}件のイベントを削除しています…`);
    for (const event of events) {
      try {
        await deleteEvent(event.id);
      } catch (error) {
        logError("Failed to delete event in batch", { eventId: event.id, error });
        failures.push(event.name || event.id);
      }
    }
    try {
      await this.loadEvents();
    } catch (error) {
      logError("Failed to reload events after batch delete", error);
    } finally {
      this.eventsLoadingTracker.end();
    }
    const deletedCount = events.length - failures.length;
    this.showAlert(
      failures.length
        ? `${deletedCount}件のイベントを削除しました。次のイベントは削除できませんでした: ${failures.join("、")}`
        : `${deletedCount}件のイベントを削除しました。`,
      { tone: failures.length ? "warning" : "success" }
    );
  }

  async handleScheduleBatchDelete() {
    // 選ばれているものすべて（選択中も含む）
    const batchIds = selectionIds(this.selectedScheduleId, this.scheduleBatchSet);
    if (batchIds.length < 2) {
      return;
    }
    const schedules = batchIds.map((id) => this.schedules.find((s) => s.id === id)).filter(Boolean);
    if (!schedules.length) {
      return;
    }
    const confirmed = await this.confirm({
      title: "選択した日程を削除",
      description: `${schedules.length}件の日程を削除します。よろしいですか？`,
      confirmLabel: "削除する",
      cancelLabel: "キャンセル"
    });
    if (!confirmed) {
      return;
    }
    this.scheduleBatchSet = new Set();
    // 選択中の日程が削除対象でも、ここでは選択を外さない（イベントの一括削除と同じ理由。
    // 削除後の loadEvents が、一覧から消えたことを選択の変更として扱い、通知まで行う）
    // 確認は上でまとめて済ませたので、各削除では確認せず、1件ずつ順番に削除する
    // （並列に確認ダイアログを開くと、後のダイアログが前のダイアログをキャンセル扱いで閉じてしまう）
    const failures = [];
    const partial = [];
    this.scheduleLoadingTracker.begin(`${schedules.length}件の日程を削除しています…`);
    for (const schedule of schedules) {
      try {
        const { cleanedUp } = await deleteSchedule(this.selectedEventId, schedule.id);
        if (!cleanedUp) partial.push(schedule.label || schedule.id);
      } catch (error) {
        logError("Failed to delete schedule in batch", { scheduleId: schedule.id, error });
        failures.push(schedule.label || schedule.id);
      }
    }
    try {
      await this.loadEvents();
      this.selectSchedule("");
    } catch (error) {
      logError("Failed to reload schedules after batch delete", error);
    } finally {
      this.scheduleLoadingTracker.end();
    }
    if (failures.length) {
      this.showAlert(`次の日程は削除できませんでした: ${failures.join("、")}`, { tone: "warning" });
    } else if (partial.length) {
      this.showAlert(
        `日程を削除しました。次の日程は、表示用のデータや GL の割り当てなど、関連データの一部を削除できませんでした: ${partial.join("、")}`,
        { tone: "warning" }
      );
    }
  }



  clearLoadingIndicators() {
    this.eventsLoadingTracker.reset();
    this.scheduleLoadingTracker.reset();
  }








  async handleFlowNavigation(target, { sourceButton = null, originPanel: providedOriginPanel = null } = {}) {
    let normalized = PANEL_CONFIG[target] ? target : "events";
    const originPanel = providedOriginPanel || sourceButton?.closest("[data-panel]")?.dataset?.panel || "";
    let config = PANEL_CONFIG[normalized] || PANEL_CONFIG.events;
    this.navigationManager.clearPendingNavigationTimer();
    this.pendingNavigationTarget = "";
    // 日程の管理で「確定」したとき（テロップ操作パネルへ進む）。日程をテロップ操作に使うものとして確定する
    const isScheduleConfirm =
      normalized === "operator" && originPanel === "schedules" && Boolean(this.selectedEventId);
    if (isScheduleConfirm) {
      this.pendingNavigationTarget = normalized;
      const committed = this.commitSelectedScheduleForTelop({ reason: "navigation" });
      if (!committed) {
        this.pendingNavigationTarget = "";
        return;
      }
      // ディスプレイの割り当てを自分の日程にするよう GAS に頼む。
      // 他の人が別の日程を表示中なら、ダイアログで判断してもらってから遷移する（遷移は manager が続ける）
      this.navigationManager.clearPendingNavigationTimer();
      const canProceed = await this.scheduleConflictManager.claimForNavigation({
        target: normalized,
        originPanel
      });
      if (!canProceed) {
        return;
      }
    }
    this.navigationManager.schedulePendingNavigationClear();
    if (normalized === "schedules") {
      const confirmed = this.confirmEventSelection({ reason: "event-confirm" });
      if (!confirmed) {
        return;
      }
    }
    this.navigationManager.showPanel(normalized);
  }



  clearScheduleConsensusState({ reason = "" } = {}) {
    this.scheduleConflictManager.reset();
    this.uiRenderer.hideScheduleConsensusToast();
  }



  setHostCommittedSchedule(
    scheduleId,
    {
      schedule = null,
      reason = "state-change",
      sync = true,
      updateContext = true,
      force = false
    } = {}
  ) {
    // EventFirebaseManager に委譲（Firebase関連の処理）
    const changed = this.firebaseManager.setHostCommittedSchedule(scheduleId, {
      schedule,
      reason,
      sync,
      force
    });
    
    const normalizedId = ensureString(scheduleId);
    
    // UI関連の処理
    if (updateContext) {
      this.uiRenderer.updateScheduleConflictState();
    }
    if (changed) {
      this.renderScheduleList();
    }
    // ディスプレイの割り当ての変更は、ここでは行わない。
    // 日程確定時の handleFlowNavigation → scheduleConflictManager.claimForNavigation だけが GAS に頼む。
    return changed;
  }


  clearOperatorPresenceState() {
    // EventFirebaseManager に委譲
    this.firebaseManager.clearOperatorPresenceState();
    // app固有のプロパティをクリア
    this.hostCommittedScheduleId = "";
    this.hostCommittedScheduleLabel = "";
    this.eventSelectionCommitted = false;
    this.pendingNavigationTarget = "";
    this.navigationManager.clearPendingNavigationTimer();
    this.scheduleConflictManager.setSubmitting(false);
    this.scheduleConflictManager.setError("");
    if (this.dom.scheduleConflictDialog) {
      this.closeDialog(this.dom.scheduleConflictDialog);
    }
    this.clearScheduleConsensusState({ reason: "presence-reset" });
    this.scheduleConflictManager.refresh();
  }

  commitSelectedScheduleForTelop({ reason = "schedule-commit" } = {}) {
    const scheduleId = this.selectedScheduleId;
    if (!scheduleId) {
      return false;
    }
    const schedule = this.getSelectedSchedule();
    const changed = this.setHostCommittedSchedule(scheduleId, {
      schedule,
      reason,
      sync: true,
      updateContext: false,
      force: true
    });
    if (this.tools?.syncOperatorContext) {
      this.tools
        .syncOperatorContext({ force: true, reason: "schedule-commit" })
        .catch((error) => logError("Failed to sync operator context after schedule commit", error));
    }
    return true;
  }

  cleanup() {
    // 内部スタッフ登録モーダル用のカタログ購読をクリーンアップ
    if (this.internalStaffRegistrationCatalogUnsubscribe) {
      this.internalStaffRegistrationCatalogUnsubscribe();
      this.internalStaffRegistrationCatalogUnsubscribe = null;
    }
    this.stopAuthSession?.();
    this.stopAuthSession = null;
    this.clearOperatorPresenceState();
    this.fullscreen.unbind();
    if (typeof document !== "undefined") {
      document.removeEventListener("keydown", this.keyboardManager.handle, true);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("beforeunload", this.cleanup);
    }
    if (this.dom.chatContainer) {
      this.dom.chatContainer.removeEventListener("pointerdown", this.chatReads.handleInteraction);
      this.dom.chatContainer.removeEventListener("focusin", this.chatReads.handleInteraction);
    }
    this.layout.closePanel({ restoreFocus: false });
    // EventStateManager のクリーンアップ
    if (this.stateManager) {
      this.stateManager.cleanup();
    }
    // 日程の競合処理（割り当ての購読）のクリーンアップ
    if (this.scheduleConflictManager) {
      this.scheduleConflictManager.cleanup();
    }
    this.layout.unobserve();
    this.chatReads.stopListener();
    this.chat.dispose();
  }





  applyScheduleLoadingState(state = this.scheduleLoadingTracker.getState()) {
    const { active, message } = state;
    schedulesPanelState.loading.active = Boolean(active);
    schedulesPanelState.loading.message = active ? message || "" : "";
  }

  async reloadSchedules() {
    if (!this.selectedEventId) {
      this.uiRenderer.revealEventSelectionCue();
      return;
    }
    this.scheduleLoadingTracker.begin("日程情報を再読み込みしています…");
    try {
      await this.loadEvents();
    } finally {
      this.scheduleLoadingTracker.end();
    }
  }

  openScheduleDialog({ mode = "create", schedule = null } = {}) {
    if (!this.dom.scheduleDialog) return;
    if (!this.selectedEventId) {
      this.uiRenderer.revealEventSelectionCue();
      return;
    }
    const isEdit = mode === "edit" && schedule;
    const selectedSchedule = this.getSelectedSchedule();
    const lastPickedDate = normalizeDateInputValue(scheduleDialogState.lastPickedDate);
    let form;
    if (isEdit) {
      form = {
        label: schedule.label || "",
        location: ensureString(schedule.location),
        date: normalizeDateInputValue(schedule.startAt || schedule.date) || lastPickedDate,
        start: extractTimePart(schedule.startAt),
        end: extractTimePart(schedule.endAt),
        recruitGl: schedule.recruitGl !== false
      };
    } else {
      // 前に使った場所・日付・時刻を初めの値にする（無ければ選んでいる日程から）
      const start = ensureString(this.lastScheduleStartTime) || extractTimePart(selectedSchedule?.startAt);
      const end = ensureString(this.lastScheduleEndTime) || extractTimePart(selectedSchedule?.endAt);
      form = {
        location: ensureString(this.lastScheduleLocation) || ensureString(selectedSchedule?.location),
        date:
          lastPickedDate ||
          normalizeDateInputValue(selectedSchedule?.date || selectedSchedule?.startAt || selectedSchedule?.endAt) ||
          formatDateKey(new Date()),
        start,
        end: end || start
      };
    }
    prepareScheduleDialog({
      mode: isEdit ? "edit" : "create",
      scheduleId: isEdit ? schedule.id : "",
      form,
      locations: collectLocationOptions(this.scheduleLocationHistory, this.schedules, form.location)
    });
    this.openDialog(this.dom.scheduleDialog);
  }

  /** 日程のダイアログの「追加」「保存」（ScheduleDialogForm.vue から）。失敗したらダイアログにエラーを出す。 */
  submitScheduleDialog() {
    if (scheduleDialogState.submitting) return;
    this.handleScheduleFormSubmit().catch((error) => {
      logError("Schedule form submit failed", error);
      scheduleDialogState.error = error.message || "日程の保存に失敗しました。";
    });
  }

  async handleScheduleFormSubmit() {
    scheduleDialogState.submitting = true;
    scheduleDialogState.error = "";
    try {
      const { mode, scheduleId, form } = scheduleDialogState;
      const values = resolveScheduleFormValues({ ...form, recruitGl: form.recruitGl !== false });
      const eventId = this.selectedEventId;
      const editing = mode === "edit";
      this.scheduleLoadingTracker.begin(editing ? "日程を更新しています…" : "日程を保存しています…");
      try {
        const savedId = editing
          ? (await updateSchedule(eventId, scheduleId, values), scheduleId)
          : await createSchedule(eventId, values, this.schedules.map((schedule) => schedule.id));
        await this.loadEvents();
        this.selectSchedule(savedId);
      } finally {
        this.scheduleLoadingTracker.end();
      }
      this.rememberLastScheduleLocation(values.location);
      this.rememberLastScheduleTimeRange(form.start, form.end);
      this.closeDialog(this.dom.scheduleDialog);
    } finally {
      scheduleDialogState.submitting = false;
    }
  }

  rememberLastScheduleLocation(value) {
    const normalized = ensureString(value).trim();
    this.lastScheduleLocation = normalized;
    if (normalized && this.scheduleLocationHistory instanceof Set) {
      this.scheduleLocationHistory.add(normalized);
    }
  }

  rememberLastScheduleTimeRange(start, end) {
    const startPart = extractTimePart(start);
    const endPart = extractTimePart(end);
    if (startPart) {
      this.lastScheduleStartTime = startPart;
    }
    if (endPart) {
      this.lastScheduleEndTime = endPart;
    }
  }


  updateMetaNote() {
    const count = this.events.length;
    if (count > 0) {
      this.eventCountNote = `登録イベント数: ${count}件`;
    } else {
      this.eventCountNote = "";
    }
    this.uiRenderer.applyMetaNote();
  }

  updateDocumentTitle() {
    if (typeof document === "undefined") {
      return;
    }
    const count = this.events.length;
    if (count > 0) {
      document.title = `イベントコントロールセンター (${count}件)`;
    } else {
      document.title = "イベントコントロールセンター";
    }
  }

  openEventDialog({ mode = "create", event = null } = {}) {
    prepareEventDialog({ mode, event });
    this.openDialog(this.dom.eventDialog);
  }

  /** イベントの追加・編集のダイアログで保存したとき。一覧を読み直して、そのイベントを選ぶ */
  async submitEventDialog() {
    const state = eventDialogState;
    if (state.saving) return;
    state.saving = true;
    state.error = "";
    const editing = state.mode === "edit";
    const name = state.name;
    try {
      this.eventsLoadingTracker.begin(editing ? "イベントを更新しています…" : "イベントを追加しています…");
      const eventId = editing
        ? (await renameEvent(state.eventId, name), state.eventId)
        : await createEvent(name, this.events.map((event) => event.id));
      await this.loadEvents();
      this.selectEvent(eventId);
      this.showAlert(`イベント「${name.trim()}」を${editing ? "更新" : "追加"}しました。`, { tone: "success" });
      this.closeDialog(this.dom.eventDialog);
    } catch (error) {
      logError("Event form submit failed", error);
      state.error = error?.message || "イベントの保存に失敗しました。";
    } finally {
      this.eventsLoadingTracker.end();
      state.saving = false;
    }
  }

  /**
   * 確認してから、イベントと、その日程・質問フォームのリンク・関連データを削除します。
   * @param {{ id: string, name?: string }} event
   */
  async deleteEventWithConfirm(event) {
    const label = event?.name || event?.id;
    const confirmed = await this.confirm({
      title: "イベントの削除",
      description: `イベント「${label}」と、その日程・質問フォームのリンクをすべて削除します。よろしいですか？`,
      confirmLabel: "削除する",
      cancelLabel: "キャンセル",
      tone: "danger"
    });
    if (!confirmed) return;
    this.eventsLoadingTracker.begin(`イベント「${label}」を削除しています…`);
    try {
      const { cleanedUp } = await deleteEvent(event.id);
      await this.loadEvents();
      this.showAlert(
        cleanedUp
          ? `イベント「${label}」を削除しました。`
          : `イベント「${label}」を削除しました。GL の応募などの関連データの一部は削除できませんでした。`,
        { tone: cleanedUp ? "success" : "warning" }
      );
    } finally {
      this.eventsLoadingTracker.end();
    }
  }


  /** キーボード操作の一覧のダイアログを受け取ります（KeyboardHelpDialog.vue がマウントしたとき）。 */
  registerKeyboardHelp(element) {
    this.keyboardHelpDialog = element || null;
    this.bindDialogDismiss(element);
  }

  /** キーボード操作の一覧を開きます（? かヘッダーのボタン）。 */
  openKeyboardHelp() {
    if (this.keyboardHelpDialog) {
      this.openDialog(this.keyboardHelpDialog);
    }
  }

  bindDialogDismiss(element) {
    if (!element) return;
    element.addEventListener("click", (event) => {
      if (event.target instanceof HTMLElement && event.target.dataset.dialogDismiss) {
        event.preventDefault();
        if (element === this.dom.confirmDialog) {
          this.resolveConfirm(false);
        } else if (element === this.dom.scheduleConflictDialog) {
          return;
        } else {
          this.closeDialog(element);
        }
      }
    });
  }

  /**
   * ダイアログを開きます（出し入れとフォーカスは BaseDialog.vue の managed が、src/events/dialog-state.js を見て行う）。
   * ほかのダイアログが開いていれば、先に閉じる（閉じたときの後始末をするため）。
   * @param {HTMLElement | null} element
   */
  openDialog(element) {
    if (!element) return;
    const active = this.activeDialog;
    if (active && active !== element) {
      this.closeDialog(active);
    }
    openDialogState(element.id);
  }

  /**
   * ダイアログを閉じ、閉じたときの後始末をします。
   * @param {HTMLElement | null} element
   */
  closeDialog(element) {
    if (!element) return;
    if (this.activeDialog === element) {
      closeDialogState(element.id);
      // 他のダイアログ表示中に保留していた日程の競合ダイアログを、ここで出す
      if (element !== this.dom.scheduleConflictDialog && this.scheduleConflictManager) {
        queueMicrotask(() => this.scheduleConflictManager.refresh());
      }
    }
    if (element === this.dom.scheduleConflictDialog) {
      this.scheduleConflictManager.setError("");
      this.pendingNavigationTarget = "";
    }
  }

  async confirm({
    title = "確認",
    description = "",
    confirmLabel = "実行する",
    cancelLabel = "キャンセル",
    tone = "danger"
  } = {}) {
    if (!this.dom.confirmDialog) {
      return window.confirm(description || title);
    }

    // 前の確認が開いたままなら、キャンセルとして終わらせてから新しい確認を出す
    if (this.confirmResolver) {
      this.resolveConfirm(false);
    }

    // 中身は ConfirmDialogContent.vue が描く
    applyConfirmOptions(this.confirmDialogState, { title, description, confirmLabel, cancelLabel, tone });

    this.openDialog(this.dom.confirmDialog);

    return await new Promise((resolve) => {
      this.confirmResolver = resolve;
    });
  }

  resolveConfirm(result) {
    const resolver = this.confirmResolver;
    this.confirmResolver = null;
    if (this.dom.confirmDialog) {
      this.closeDialog(this.dom.confirmDialog);
    }
    if (typeof resolver === "function") {
      resolver(result);
    }
  }

  setFormError(element, message = "") {
    if (!element) return;
    if (message) {
      element.hidden = false;
      element.textContent = message;
    } else {
      element.hidden = true;
      element.textContent = "";
    }
  }

  /**
   * 内部スタッフ登録のダイアログを開きます（初めてログインした人。中身は InternalStaffRegistrationForm.vue）。
   * @param {import("firebase/auth").User} user
   * @param {string[]} eventIds 登録できるイベント
   */
  /**
   * ログインしている人が、確定したイベントの内部スタッフに登録されていなければ、登録のダイアログを開きます。
   * 読めなくても、イベントの確定はそのまま続ける。
   * @param {string} eventId
   */
  promptInternalStaffRegistration(eventId) {
    const user = this.currentUser;
    const email = ensureString(user?.email).trim();
    if (!user || !email || !ensureString(eventId).trim()) {
      return;
    }
    fetchIsRegisteredInternalStaff(eventId, email)
      .then((registered) => {
        if (!registered && this.currentUser === user) {
          return this.showInternalStaffRegistrationModal(user, [eventId]);
        }
      })
      .catch((error) => console.warn("内部スタッフの登録を確かめられませんでした", error));
  }

  async showInternalStaffRegistrationModal(user, eventIds = []) {
    const dialog = this.dom.internalStaffRegistrationDialog;
    if (!dialog) {
      return;
    }
    const events = await Promise.all(
      eventIds.map(async (eventId) => ({ id: eventId, name: await this.resolveRegistrationEventName(eventId) }))
    );
    prepareInternalStaffRegistration({ events, user });
    this.openDialog(dialog);
  }

  /** 登録できるイベントの名前。イベントの一覧に無ければ GL の設定から読み、読めなければイベントの ID にする。 */
  async resolveRegistrationEventName(eventId) {
    const found = this.events.find((event) => ensureString(event.id) === eventId);
    if (found) {
      return ensureString(found.name) || eventId;
    }
    try {
      const glEvent = (await get(getGlEventConfigRef(eventId))).val();
      if (glEvent && typeof glEvent === "object" && glEvent.name) {
        return ensureString(glEvent.name);
      }
    } catch {
      // 読む権限が無いこともある。そのときはイベントの ID を出す
    }
    return eventId;
  }

  /** 内部スタッフ登録のダイアログの「登録する」（InternalStaffRegistrationForm.vue から）。 */
  async submitInternalStaffRegistration() {
    const state = internalStaffRegistrationState;
    if (state.busy) {
      return;
    }
    const result = buildInternalStaffRegistration(state);
    if (result.error) {
      state.error = result.error;
      document.getElementById(`flow-internal-staff-${result.focus}`)?.focus();
      return;
    }
    state.busy = true;
    state.error = "";
    try {
      await set(push(getGlApplicationsRef(result.eventId)), {
        ...result.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      this.closeDialog(this.dom.internalStaffRegistrationDialog);
      this.showAlert("内部スタッフとして登録しました。", { tone: "success" });
    } catch (error) {
      logError("Failed to register internal staff", error);
      state.error = error?.message || "内部スタッフの登録に失敗しました。";
    } finally {
      state.busy = false;
    }
  }

  /** 内部スタッフ登録のダイアログの学部の一覧を、学部・学科のカタログに合わせます。 */
  initInternalStaffRegistrationCatalog() {
    if (this.internalStaffRegistrationCatalogUnsubscribe) {
      this.internalStaffRegistrationCatalogUnsubscribe();
    }
    this.internalStaffRegistrationCatalogUnsubscribe = onValue(glIntakeFacultyCatalogRef, (snapshot) => {
      internalStaffRegistrationState.faculties = normalizeFacultyList(snapshot.val() || {});
    });
  }
}
