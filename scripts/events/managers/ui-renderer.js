// ui-renderer.js: イベント管理画面のUI描画を担当します。
// サマリー表示、アクションパネル状態、選択ノート、チャットインジケーターなどのUI更新を管理します。

import { eventsPanelState } from "../../../src/events/events-panel-state.js";
import { schedulesPanelState } from "../../../src/events/schedules-panel-state.js";

/**
 * UI描画クラス
 * EventAdminApp からUI描画機能を分離したモジュール
 */
export class EventUIRenderer {
  constructor(app) {
    this.app = app;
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

