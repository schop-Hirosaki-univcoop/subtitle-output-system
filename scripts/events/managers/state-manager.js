// state-manager.js: イベント管理画面の状態管理を担当します。
// イベント・日程の選択状態、リスナー管理、選択コンテキストの構築を管理します。

import { ensureString } from "../../shared/text.js";
import { logError } from "../helpers.js";
import { derivePresenceScheduleKey } from "../../shared/presence-keys.js";

/**
 * 状態管理クラス
 * EventAdminApp から状態管理機能を分離したモジュール
 */
export class EventStateManager {
  #selectedEventId = "";
  #selectedScheduleId = "";

  /** 選んでいるイベント。入れるときに前後の空白を除くので、読む所で整え直さない */
  get selectedEventId() {
    return this.#selectedEventId;
  }

  set selectedEventId(value) {
    this.#selectedEventId = ensureString(value);
  }

  /** 選んでいる日程。入れるときに前後の空白を除くので、読む所で整え直さない */
  get selectedScheduleId() {
    return this.#selectedScheduleId;
  }

  set selectedScheduleId(value) {
    this.#selectedScheduleId = ensureString(value);
  }

  constructor(app) {
    this.app = app;
    
    // 状態管理関連のプロパティ
    this.events = [];
    this.selectedEventId = "";
    this.eventBatchSet = new Set();
    this.schedules = [];
    this.selectedScheduleId = "";
    this.scheduleBatchSet = new Set();
    this.selectionListeners = new Set();
    this.eventListeners = new Set();
    this.suppressSelectionNotifications = false;
    this.lastSelectionSignature = "";
    this.lastSelectionSource = "";
    this.forceSelectionBroadcast = true;
  }

  /**
   * 選択リスナーを追加します。
   * @param {Function} listener
   * @returns {Function} リスナーを削除する関数
   */
  addSelectionListener(listener) {
    if (typeof listener !== "function") {
      return () => {};
    }
    this.selectionListeners.add(listener);
    this.forceSelectionBroadcast = true;
    return () => {
      this.selectionListeners.delete(listener);
    };
  }

  /**
   * イベントリスナーを追加します。
   * @param {Function} listener
   * @returns {Function} リスナーを削除する関数
   */
  addEventListener(listener) {
    if (typeof listener !== "function") {
      return () => {};
    }
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  /**
   * 選択リスナーに通知します。
   * @param {string} source
   */
  notifySelectionListeners(source = "host") {
    if (this.suppressSelectionNotifications) {
      return;
    }
    const detail = { ...this.getCurrentSelectionContext(), source };
    const signature = [
      detail.eventId,
      detail.scheduleId,
      detail.eventName,
      detail.scheduleLabel,
      detail.startAt,
      detail.endAt
    ].join("::");
    if (
      !this.forceSelectionBroadcast &&
      signature === this.lastSelectionSignature &&
      source === this.lastSelectionSource
    ) {
      return;
    }
    this.lastSelectionSignature = signature;
    this.lastSelectionSource = source;
    this.forceSelectionBroadcast = false;
    this.selectionListeners.forEach((listener) => {
      try {
        listener(detail);
      } catch (error) {
        logError("Selection listener failed", error);
      }
    });
  }

  /**
   * イベントリスナーに通知します。
   */
  notifyEventListeners() {
    const snapshot = this.getParticipantEventsSnapshot();
    this.eventListeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (error) {
        logError("Event listener failed", error);
      }
    });
  }

  /**
   * 現在の選択コンテキストを取得します。
   * @returns {object}
   */
  getCurrentSelectionContext() {
    const event = this.app.getSelectedEvent();
    const selectedSchedule = this.app.getSelectedSchedule();
    const committedScheduleId = this.app.hostCommittedScheduleId;
    const committedScheduleLabel = this.app.hostCommittedScheduleLabel;
    const committedSchedule = committedScheduleId ? this.app.getCommittedSchedule() : null;
    const schedule = selectedSchedule || committedSchedule || null;
    const fallbackScheduleId = this.selectedScheduleId || committedScheduleId;
    const scheduleId = ensureString(schedule?.id) || fallbackScheduleId;
    const scheduleLabel = ensureString(schedule?.label) || committedScheduleLabel || scheduleId;
    const startAt = ensureString(schedule?.startAt) || ensureString(committedSchedule?.startAt);
    const endAt = ensureString(schedule?.endAt) || ensureString(committedSchedule?.endAt);
    const location = ensureString(schedule?.location) || ensureString(committedSchedule?.location);
    const committedScheduleKey = committedScheduleId
      ? derivePresenceScheduleKey(
          ensureString(event?.id || ""),
          { scheduleId: committedScheduleId, scheduleLabel: committedScheduleLabel },
          ensureString(this.app.firebaseManager?.hostPresenceSessionId)
        )
      : "";
    const scheduleKey = derivePresenceScheduleKey(
      ensureString(event?.id || ""),
      { scheduleId, scheduleLabel },
      ensureString(this.app.firebaseManager?.hostPresenceSessionId)
    );
    return {
      eventId: event?.id || "",
      eventName: event?.name || event?.id || "",
      scheduleId,
      scheduleLabel,
      startAt,
      endAt,
      location,
      committedScheduleId,
      committedScheduleLabel,
      committedScheduleKey,
      scheduleKey
    };
  }

  /**
   * 参加者イベントスナップショットを取得します。
   * @returns {Array}
   */
  getParticipantEventsSnapshot() {
    return this.events.map((event) => ({
      ...event,
      schedules: Array.isArray(event.schedules)
        ? event.schedules.map((schedule) => ({ ...schedule }))
        : []
    }));
  }

  /**
   * 状態をリセットします。
   */
  resetState() {
    this.events = [];
    this.selectedEventId = "";
    this.eventBatchSet.clear();
    this.schedules = [];
    this.selectedScheduleId = "";
    this.scheduleBatchSet.clear();
    this.forceSelectionBroadcast = true;
    this.suppressSelectionNotifications = false;
    this.lastSelectionSignature = "";
    this.lastSelectionSource = "";
    this.selectionListeners.clear();
    this.eventListeners.clear();
  }

  /**
   * クリーンアップ処理を行います。
   */
  cleanup() {
    this.selectionListeners.clear();
    this.eventListeners.clear();
  }
}

