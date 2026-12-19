// navigation-manager.js: イベント管理画面の画面遷移制御を担当します。
// どのパネルを開くか（開けなければ選ぶよう促す）と、開いたときの準備を受け持つ。パネルの出し入れとボタンの押せる・押せないは部品が状態から決める（EventsWorkspace.vue）。

import { PANEL_CONFIG } from "../config.js";
import { logError } from "../helpers.js";
import { selectionState, activeStage, canActivatePanelNow } from "../../../src/events/selection-state.js";

/**
 * 画面遷移制御クラス
 * EventAdminApp から画面遷移制御機能を分離したモジュール
 */
export class EventNavigationManager {
  // 開いているパネルと進み具合の正本は src/events/selection-state.js
  /** 進み具合（開いているパネルから求める） */
  get stage() {
    return activeStage.value;
  }

  get activePanel() {
    return selectionState.activePanel;
  }

  set activePanel(value) {
    selectionState.activePanel = value;
  }

  /** 日程を確定してテロップ操作へ進む途中の行き先（src/events/selection-state.js） */
  get pendingNavigationTarget() {
    return selectionState.pendingTarget;
  }

  set pendingNavigationTarget(value) {
    selectionState.pendingTarget = String(value || "");
  }

  constructor(app) {
    this.app = app;
    
    // 画面遷移関連のプロパティ
    this.activePanel = "events";
    this.pendingNavigationTarget = "";
    this.pendingNavigationClearTimer = 0;
  }


  /**
   * パネルを表示します。
   * @param {string} panel
   */
  showPanel(panel) {
    const normalized = PANEL_CONFIG[panel] ? panel : "events";
    const config = PANEL_CONFIG[normalized] || PANEL_CONFIG.events;
    if (config.requireEvent && !this.app.selectedEventId) {
      this.app.uiRenderer.revealEventSelectionCue();
      this.activePanel = "events";
      return;
    }
    if (config.requireSchedule && !this.app.selectedScheduleId) {
      this.app.uiRenderer.revealScheduleSelectionCue();
      this.activePanel = this.app.selectedEventId ? "schedules" : "events";
      return;
    }
    this.activePanel = normalized;
    if (config.stage === "tabs") {
      this.app.tools.prepareFrames();
      const hasSelection = this.app.selectedEventId && this.app.selectedScheduleId;
      if (config.requireSchedule && hasSelection) {
        this.app.tools.setPendingSync(false);
        this.app.tools
          .syncEmbeddedTools({ reason: "panel-activation" })
          .catch((error) => logError("Failed to sync tools", error));
      } else if (this.app.tools.isPendingSync() && hasSelection) {
        this.app.tools.setPendingSync(false);
        this.app.tools
          .syncEmbeddedTools({ reason: "pending-sync-flush" })
          .catch((error) => logError("Failed to sync tools", error));
      }
    }
    this.handlePanelSetup(normalized, config).catch((error) => logError("Failed to prepare panel", error));
    
    // パネル表示後にflow-stage-panelsにフォーカスを当てる
    if (this.app.dom.flowStagePanels) {
      // 次のフレームでフォーカスを当てる（DOM更新を待つ）
      requestAnimationFrame(() => {
        if (this.app.dom.flowStagePanels && !this.app.activeDialog) {
          this.app.dom.flowStagePanels.focus();
        }
      });
    }
  }

  /**
   * パネルセットアップを処理します。
   * @param {string} panel
   * @param {object} config
   */
  async handlePanelSetup(panel, config) {
    if (config.stage !== "tabs") {
      await this.app.tools.setToolPanelsActive({ dictionary: false, logs: false });
      return;
    }
    if (config.requireSchedule) {
      await this.app.tools.setToolPanelsActive({ dictionary: false, logs: false });
      return;
    }
    if (panel === "dictionary") {
      await this.app.tools.setToolPanelsActive({ dictionary: true, logs: false });
    } else if (panel === "logs") {
      await this.app.tools.setToolPanelsActive({ dictionary: false, logs: true });
    } else {
      await this.app.tools.setToolPanelsActive({ dictionary: false, logs: false });
    }
  }

  /**
   * パネルを有効化できるかどうかを判定します。
   * @param {string} panel
   * @param {object} config
   * @returns {boolean}
   */
  canActivatePanel(panel) {
    return canActivatePanelNow(panel);
  }

  /**
   * オペレーターパネルのフォールバックターゲットを取得します。
   * @param {object} options
   * @returns {string}
   */
  getOperatorPanelFallbackTarget({ preferSchedules = false } = {}) {
    if (this.canActivatePanel("schedules", PANEL_CONFIG.schedules)) {
      return "schedules";
    }
    return "events";
  }












  /**
   * 保留中のナビゲーションタイマーをクリアします。
   */
  clearPendingNavigationTimer() {
    if (!this.pendingNavigationClearTimer) {
      return;
    }
    const timerHost = this.getTimerHost();
    timerHost.clearTimeout(this.pendingNavigationClearTimer);
    this.pendingNavigationClearTimer = 0;
  }

  /**
   * 保留中のナビゲーションクリアをスケジュールします。
   */
  schedulePendingNavigationClear() {
    const timerHost = this.getTimerHost();
    this.clearPendingNavigationTimer();
    this.pendingNavigationClearTimer = timerHost.setTimeout(() => {
      this.pendingNavigationClearTimer = 0;
      this.pendingNavigationTarget = "";
    }, this.getPendingNavigationClearDelayMs());
  }

  /**
   * タイマーホストを取得します。
   * @returns {object}
   */
  getTimerHost() {
    if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
      return window;
    }
    if (typeof global !== "undefined" && typeof global.setTimeout === "function") {
      return global;
    }
    return {
      setTimeout: () => 0,
      clearTimeout: () => {}
    };
  }

  /**
   * 保留中のナビゲーションクリアの遅延時間を取得します。
   * @returns {number}
   */
  getPendingNavigationClearDelayMs() {
    return 5_000;
  }

  /**
   * 状態をリセットします。
   */
  resetState() {
    this.activePanel = "events";
    this.pendingNavigationTarget = "";
    this.clearPendingNavigationTimer();
  }
}

