// context-manager.js: events の画面で選んでいるもの（文脈）を、テロップ操作の state に入れます。
import { telopControlsState } from "../../src/operator/telop-controls-state.js";
import { ensureString } from "../shared/text.js";
import { derivePresenceScheduleKey } from "../shared/presence-keys.js";
import * as Questions from "./questions.js";

/**
 * コンテキスト管理クラス
 * テロップ操作はいつも events の画面に埋め込まれていて、文脈は events の画面の選択の状態から来る。
 */
export class ContextManager {
  constructor(app) {
    this.app = app;
  }

  /** 文脈が何も選ばれていないときの形 */
  static emptyPageContext() {
    return {
      eventId: "",
      scheduleId: "",
      eventName: "",
      scheduleLabel: "",
      startAt: "",
      endAt: "",
      scheduleKey: ""
    };
  }

  /**
   * ページ読み込み時に抽出した文脈情報をアプリケーションのstateに反映します。
   * URL指定のチャンネルが存在する場合にはローカルstateの選択肢として保持します。
   */
  applyContextToState() {
    if (!this.app.state) return;
    const context = this.app.pageContext || {};
    const selectionConfirmed = context.selectionConfirmed === true;
    const scheduleKey = derivePresenceScheduleKey(
      context.eventId,
      {
        scheduleKey: context.scheduleKey,
        scheduleId: context.scheduleId,
        scheduleLabel: context.scheduleLabel
      }
    );
    const committedScheduleKey = derivePresenceScheduleKey(
      context.eventId,
      {
        scheduleKey: context.committedScheduleKey,
        scheduleId: context.committedScheduleId,
        scheduleLabel: context.committedScheduleLabel
      }
    );
    this.app.state.activeEventId = selectionConfirmed ? ensureString(context.eventId) : "";
    this.app.state.activeScheduleId = selectionConfirmed ? ensureString(context.scheduleId) : "";
    this.app.state.activeEventName = selectionConfirmed ? context.eventName || "" : "";
    this.app.state.activeScheduleLabel = selectionConfirmed ? context.scheduleLabel || "" : "";
    this.app.state.selectionConfirmed = selectionConfirmed;
    this.app.state.committedScheduleId = context.committedScheduleId || "";
    this.app.state.committedScheduleLabel = context.committedScheduleLabel || "";
    this.app.state.committedScheduleKey = committedScheduleKey;
    if (selectionConfirmed && committedScheduleKey) {
      this.app.state.currentSchedule = committedScheduleKey;
      this.app.state.lastNormalSchedule = committedScheduleKey;
    } else if (selectionConfirmed && scheduleKey) {
      this.app.state.currentSchedule = scheduleKey;
      this.app.state.lastNormalSchedule = scheduleKey;
    } else if (!selectionConfirmed) {
      this.app.state.currentSchedule = "";
      this.app.state.lastNormalSchedule = "";
    }
  }

  /**
   * 画面コンテキストに保持しているイベント/日程選択情報を初期状態へ戻します。
   * 既存のその他のメタデータは維持しつつ、selectionConfirmedをfalseに戻します。
   */
  resetPageContextSelection() {
    let baseContext = {};
    if (this.app.pageContext && typeof this.app.pageContext === "object") {
      baseContext = { ...this.app.pageContext };
    } else if (this.app.initialPageContext && typeof this.app.initialPageContext === "object") {
      baseContext = { ...this.app.initialPageContext };
    }
    this.app.pageContext = {
      ...baseContext,
      eventId: "",
      scheduleId: "",
      eventName: "",
      scheduleLabel: "",
      startAt: "",
      endAt: "",
      scheduleKey: "",
      committedScheduleId: "",
      committedScheduleLabel: "",
      committedScheduleKey: "",
      selectionConfirmed: false
    };
    if (this.app.state) {
      this.app.state.selectionConfirmed = false;
      // 前回の選択情報をクリア
      this.app.state.activeEventId = "";
      this.app.state.activeScheduleId = "";
      this.app.state.activeEventName = "";
      this.app.state.activeScheduleLabel = "";
      this.app.state.currentSchedule = "";
      this.app.state.lastNormalSchedule = "";
      // channelAssignmentもクリアして、古い割り当て情報が表示されないようにする
      this.app.state.channelAssignment = null;
    }
  }

  /**
   * events の画面で選んでいるもの（src/events/operator-embed.js の operatorContext）を、state に入れます。
   * ログインの準備が済む前は入れない（済んだときに renderLoggedInUi が、その時の選択を入れる）。
   * @param {Record<string, any>} context
   */
  applyEventsContext(context = {}) {
    if (!this.app.isAuthorized) {
      return;
    }
    const eventId = ensureString(context.eventId);
    const scheduleId = ensureString(context.scheduleId);
    const eventName = ensureString(context.eventName);
    const scheduleLabel = ensureString(context.scheduleLabel);
    const committedScheduleId = ensureString(context.committedScheduleId);
    const committedScheduleLabel = ensureString(context.committedScheduleLabel);
    const committedScheduleKey = ensureString(context.committedScheduleKey);
    const startAt = ensureString(context.startAt);
    const endAt = ensureString(context.endAt);
    const scheduleKeyFromContext = ensureString(context.scheduleKey);
    const presenceEntryId = ensureString(context.presenceEntryId || context.entryId || context.sessionId);
    const scheduleKey = derivePresenceScheduleKey(
      eventId,
      { scheduleKey: scheduleKeyFromContext, scheduleId, scheduleLabel },
      presenceEntryId
    );
    const resolvedCommittedKey = derivePresenceScheduleKey(
      eventId,
      {
        scheduleKey: committedScheduleKey,
        scheduleId: committedScheduleId,
        scheduleLabel: committedScheduleLabel
      },
      presenceEntryId
    );

    const selectionConfirmed = context.selectionConfirmed === true;
    const effectiveEventId = selectionConfirmed ? eventId : "";
    const baseContext = { ...(this.app.pageContext || {}) };
    if (!selectionConfirmed) {
      baseContext.eventId = "";
      baseContext.scheduleId = "";
      baseContext.eventName = "";
      baseContext.scheduleLabel = "";
      baseContext.startAt = "";
      baseContext.endAt = "";
      baseContext.scheduleKey = "";
      baseContext.committedScheduleId = "";
      baseContext.committedScheduleLabel = "";
      baseContext.committedScheduleKey = "";
    }

    this.app.pageContext = {
      ...baseContext,
      eventId: selectionConfirmed ? eventId : "",
      scheduleId: selectionConfirmed ? scheduleId : "",
      eventName: selectionConfirmed ? eventName : "",
      scheduleLabel: selectionConfirmed ? scheduleLabel : "",
      committedScheduleId: selectionConfirmed ? committedScheduleId : "",
      committedScheduleLabel: selectionConfirmed ? committedScheduleLabel : "",
      committedScheduleKey: selectionConfirmed ? resolvedCommittedKey : "",
      startAt: selectionConfirmed ? startAt : "",
      endAt: selectionConfirmed ? endAt : "",
      scheduleKey: selectionConfirmed ? scheduleKey : "",
      selectionConfirmed
    };

    this.applyContextToState();

    if (!this.app.state.scheduleMetadata || !(this.app.state.scheduleMetadata instanceof Map)) {
      this.app.state.scheduleMetadata = new Map();
    }

    if (scheduleKey) {
      this.app.state.scheduleMetadata.set(scheduleKey, {
        key: scheduleKey,
        eventId,
        scheduleId,
        eventName,
        label: scheduleLabel || scheduleId,
        startAt,
        endAt
      });
    }
    if (resolvedCommittedKey) {
      this.app.state.scheduleMetadata.set(resolvedCommittedKey, {
        key: resolvedCommittedKey,
        eventId,
        scheduleId: committedScheduleId,
        eventName,
        label: committedScheduleLabel || committedScheduleId,
        startAt,
        endAt
      });
    }

    if (this.app.isAuthorized) {
      if (this.app.dom.mainContainer) this.app.dom.mainContainer.hidden = false;
      telopControlsState.shown = true;
    }

    Questions.updateScheduleContext(this.app, { force: true });
  }

  /**
   * アプリケーションの初期化が完了するまで待機します。
   * 埋め込み環境で使用されます。
   * @returns {Promise<void>}
   */
  waitUntilReady() {
    if (this.app.isAuthorized) {
      return Promise.resolve();
    }
    if (this.app.embedReadyDeferred?.promise) {
      return this.app.embedReadyDeferred.promise;
    }
    let resolve;
    const promise = new Promise((res) => {
      resolve = res;
    });
    this.app.embedReadyDeferred = { promise, resolve };
    return promise;
  }
}

