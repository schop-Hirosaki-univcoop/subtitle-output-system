// ui-renderer.js: イベント管理画面のUI描画を担当します。
// サマリー表示、アクションパネル状態、選択ノート、チャットインジケーターなどのUI更新を管理します。

import { eventsPanelState } from "../../../src/events/events-panel-state.js";
import { schedulesPanelState } from "../../../src/events/schedules-panel-state.js";
import { chatUnreadCount } from "../../../src/events/chat.js";

/**
 * UI描画クラス
 * EventAdminApp からUI描画機能を分離したモジュール
 */
export class EventUIRenderer {
  constructor(app) {
    this.app = app;
  }






  /**
   * チャットインジケーターを更新します。
   */
  refreshChatIndicators() {
    this.refreshMobileChatIndicator();
    this.refreshDesktopChatIndicator();
  }

  /**
   * デスクトップチャットインジケーターを更新します。
   */
  refreshDesktopChatIndicator() {
    const container = this.app.dom.chatContainer;
    const hasAttention = chatUnreadCount.value > 0;
    if (container) {
      container.toggleAttribute("data-has-updates", hasAttention);
    }
  }

  /**
   * モバイルチャットインジケーターを更新します。
   */
  refreshMobileChatIndicator() {
    const button = this.app.dom.chatMobileToggle;
    const badge = this.app.dom.chatMobileBadge;
    const srText = this.app.dom.chatMobileBadgeText;
    const count = chatUnreadCount.value;
    const hasAttention = count > 0;
    const isMobile = this.app.layout.isMobile();
    const isChatOpen = this.app.layout.activeMobilePanel === "chat";
    const shouldShow = isMobile && !isChatOpen && hasAttention;

    if (button) {
      if (shouldShow) {
        button.setAttribute("data-has-updates", "true");
      } else {
        button.removeAttribute("data-has-updates");
      }
    }

    if (badge) {
      if (shouldShow) {
        badge.textContent = count > 99 ? "99+" : String(count);
        badge.removeAttribute("hidden");
      } else {
        badge.textContent = "";
        badge.setAttribute("hidden", "");
      }
    }

    if (srText) {
      if (hasAttention) {
        const announce = count > 99 ? "99件以上" : `${count}件`;
        srText.textContent = `新着メッセージが${announce}あります`;
      } else {
        srText.textContent = "";
      }
    }
  }

  /**
   * メタノートを適用します。
   */
  applyMetaNote() {
    if (!this.app.dom.metaNote) {
      return;
    }
    const note = (this.app.eventCountNote || "").trim();
    if (!note) {
      this.app.dom.metaNote.hidden = true;
      this.app.dom.metaNote.textContent = "";
      return;
    }
    this.app.dom.metaNote.hidden = false;
    this.app.dom.metaNote.textContent = note;
  }

  /**
   * イベント選択キューを表示します。
   */
  revealEventSelectionCue() {
    eventsPanelState.selectionNote.highlight = true;
    setTimeout(() => {
      eventsPanelState.selectionNote.highlight = false;
    }, 600);
    document.getElementById("flow-event-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /**
   * スケジュール選択キューを表示します。
   */
  revealScheduleSelectionCue() {
    schedulesPanelState.selectionNote.highlight = true;
    setTimeout(() => {
      schedulesPanelState.selectionNote.highlight = false;
    }, 600);
    document.getElementById("flow-schedule-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

