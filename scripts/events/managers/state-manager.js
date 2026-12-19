// state-manager.js: イベント管理画面の状態管理を担当します。
// 選んでいるものの正本は src/events/selection-state.js。ここは、選択が変わったことを埋め込みのツールに知らせるリスナーと、その文脈を作る。

import {
  selectionState,
  eventSchedules,
  setSelectedEventId,
  setSelectedScheduleId,
  resetSelection
} from "../../../src/events/selection-state.js";

/**
 * 状態管理クラス
 * EventAdminApp から状態管理機能を分離したモジュール
 */
export class EventStateManager {
  // 選んでいるものの正本は src/events/selection-state.js。ここは同じ値を読み書きする窓口（書き写しはしない）

  get events() {
    return selectionState.events;
  }

  set events(value) {
    selectionState.events = Array.isArray(value) ? value : [];
  }

  /** 選んでいるイベント。入れるときに前後の空白を除くので、読む所で整え直さない */
  get selectedEventId() {
    return selectionState.selectedEventId;
  }

  set selectedEventId(value) {
    setSelectedEventId(value);
  }

  get eventBatchSet() {
    return selectionState.eventBatch;
  }

  set eventBatchSet(value) {
    selectionState.eventBatch = new Set(value);
  }

  /** 選んでいるイベントの日程の一覧（イベントの一覧から求める） */
  get schedules() {
    return eventSchedules.value;
  }

  /** 選んでいる日程。入れるときに前後の空白を除くので、読む所で整え直さない */
  get selectedScheduleId() {
    return selectionState.selectedScheduleId;
  }

  set selectedScheduleId(value) {
    setSelectedScheduleId(value);
  }

  get scheduleBatchSet() {
    return selectionState.scheduleBatch;
  }

  set scheduleBatchSet(value) {
    selectionState.scheduleBatch = new Set(value);
  }

  constructor(app) {
    this.app = app;
    
  }







  /**
   * 状態をリセットします。
   */
  resetState() {
    resetSelection();
  }

}

