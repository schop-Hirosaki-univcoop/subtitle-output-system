// event-panel.js: イベント管理パネルの実装です。
// イベントの作成、編集、削除、一覧表示を担当します。

import {
  database,
  ref,
  get,
  set,
  update,
  getNormalQuestionsByTokens
} from "../../shared/firebase/client.js";
import { logError } from "../helpers.js";
import { ensureString } from "../../shared/text.js";
import { generateShortId, toMillis, normalizeKey } from "../../shared/admin-utils.js";
import { buildEventCleanupUpdates } from "./event-cleanup.js";
import {
  QUESTION_INTAKE_EVENTS_PATH,
  QUESTION_INTAKE_SCHEDULES_PATH,
  questionIntakeEventPath,
  questionIntakeSchedulesPath,
  questionIntakeSchedulePath,
  questionIntakeScheduleTokensPath,
  questionIntakeTokenPath,
  glEventConfigPath,
  glApplicationsPath,
  glAssignmentsPath,
  renderEventPath
} from "../../shared/rtdb-paths.js";

/**
 * イベント管理パネルのマネージャークラス
 * EventAdminApp からイベント管理機能を分離したモジュール
 */
export class EventPanelManager {
  // 選択状態の正本は EventStateManager（app.stateManager）。ここでは同じ値を読み書きするだけ。
  get events() {
    return this.app.stateManager.events;
  }

  set events(value) {
    this.app.stateManager.events = value;
  }

  get selectedEventId() {
    return this.app.stateManager.selectedEventId;
  }

  set selectedEventId(value) {
    this.app.stateManager.selectedEventId = value;
  }

  get eventBatchSet() {
    return this.app.stateManager.eventBatchSet;
  }

  set eventBatchSet(value) {
    this.app.stateManager.eventBatchSet = value;
  }

  constructor(app) {
    this.app = app;
    this.dom = app.dom;
    this.bindDom();
  }

  bindDom() {
    // DOM イベントのバインドは app.js で行うため、ここでは最小限の初期化のみ
  }

  /**
   * イベント一覧を読み込む
   * @returns {Promise<Array>} 正規化されたイベント配列
   */
  async loadEvents() {
    const [eventsSnapshot, schedulesSnapshot] = await Promise.all([
      get(ref(database, QUESTION_INTAKE_EVENTS_PATH)),
      get(ref(database, QUESTION_INTAKE_SCHEDULES_PATH))
    ]);

    const eventsValue = eventsSnapshot.exists() ? eventsSnapshot.val() : {};
    const schedulesTree = schedulesSnapshot.exists() ? schedulesSnapshot.val() : {};

    const normalized = Object.entries(eventsValue).map(([eventId, eventValue]) => {
      const scheduleBranch = schedulesTree?.[eventId] && typeof schedulesTree[eventId] === "object"
        ? schedulesTree[eventId]
        : {};
      const schedules = Object.entries(scheduleBranch).map(([scheduleId, scheduleValue]) => ({
        id: ensureString(scheduleId),
        label: ensureString(scheduleValue?.label),
        location: ensureString(scheduleValue?.location),
        date: ensureString(scheduleValue?.date || ""),
        startAt: ensureString(scheduleValue?.startAt || scheduleValue?.date),
        endAt: ensureString(scheduleValue?.endAt || ""),
        recruitGl: scheduleValue?.recruitGl !== false,
        createdAt: scheduleValue?.createdAt || 0
      }));

      schedules.sort((a, b) => {
        const startDiff = toMillis(a.startAt || a.createdAt) - toMillis(b.startAt || b.createdAt);
        if (startDiff !== 0) return startDiff;
        return a.id.localeCompare(b.id, "ja", { numeric: true });
      });

      return {
        id: ensureString(eventId),
        name: ensureString(eventValue?.name) || ensureString(eventId),
        schedules,
        scheduleCount: schedules.length,
        createdAt: eventValue?.createdAt || 0,
        updatedAt: eventValue?.updatedAt || 0
      };
    });

    normalized.sort((a, b) => {
      const createdDiff = toMillis(a.createdAt) - toMillis(b.createdAt);
      if (createdDiff !== 0) return createdDiff;
      return a.name.localeCompare(b.name, "ja", { numeric: true });
    });

    this.events = normalized;
    return this.events;
  }

  /**
   * イベント一覧を描画する（Vue の EventsPanel.vue が描く。ここでは状態を合わせるだけ）
   */
  renderEvents() {
    this.app.renderEvents();
  }

  /**
   * イベントを選択する
   * @param {string} eventId - 選択するイベントID
   */
  selectEvent(eventId) {
    // app.js の selectEvent を呼び出す（段階的移行のため）
    this.app.selectEvent(eventId);
  }

  /**
   * イベントを作成する
   * @param {string} name - イベント名
   * @returns {Promise<string>} 作成されたイベントID
   */
  async createEvent(name) {
    const trimmed = normalizeKey(name || "");
    if (!trimmed) {
      throw new Error("イベント名を入力してください。");
    }

    const existingIds = new Set(this.events.map((event) => event.id));
    let eventId = generateShortId("evt_");
    while (existingIds.has(eventId)) {
      eventId = generateShortId("evt_");
    }

    const now = Date.now();
    this.app.eventsLoadingTracker.begin("イベントを追加しています…");
    try {
      await set(ref(database, questionIntakeEventPath(eventId)), {
        name: trimmed,
        createdAt: now,
        updatedAt: now
      });
      await this.app.loadEvents();
      this.app.selectEvent(eventId);
    } finally {
      this.app.eventsLoadingTracker.end();
    }
    return eventId;
  }

  /**
   * イベントを更新する
   * @param {string} eventId - 更新するイベントID
   * @param {string} name - 新しいイベント名
   */
  async updateEvent(eventId, name) {
    const trimmed = normalizeKey(name || "");
    if (!trimmed) {
      throw new Error("イベント名を入力してください。");
    }
    if (!eventId) {
      throw new Error("イベントIDが不明です。");
    }

    const now = Date.now();
    this.app.eventsLoadingTracker.begin("イベントを更新しています…");
    try {
      await update(ref(database), {
        [`${questionIntakeEventPath(eventId)}/name`]: trimmed,
        [`${questionIntakeEventPath(eventId)}/updatedAt`]: now
      });
      await this.app.loadEvents();
      this.app.selectEvent(eventId);
    } finally {
      this.app.eventsLoadingTracker.end();
    }
  }

  /**
   * イベントを削除する
   * @param {Object} event - 削除するイベントオブジェクト
   */
  /**
   * イベントを削除する
   * @param {Object} event
   * @param {{ confirm?: boolean, reload?: boolean }} [options]
   *   confirm: 削除前に確認する（一括削除では呼び出し側でまとめて確認するため false）
   *   reload: 削除後に一覧を読み直して通知する（一括削除では最後に1回だけ行うため false）
   * @returns {Promise<boolean>} 削除した場合は true、確認でキャンセルされた場合は false
   */
  async deleteEvent(event, { confirm = true, reload = true } = {}) {
    const eventId = event?.id;
    // イベントIDが空文字列でないことを確認（空文字列だとルートパスへの更新となり権限エラーになる）
    if (!eventId || String(eventId).trim() === "") {
      throw new Error("イベントIDが不明です。");
    }
    const trimmedEventId = String(eventId).trim();
    const label = event?.name || trimmedEventId;
    const confirmed = !confirm || await this.app.confirm({
      title: "イベントの削除",
      description: `イベント「${label}」と、その日程・質問フォームのリンクをすべて削除します。よろしいですか？`,
      confirmLabel: "削除する",
      cancelLabel: "キャンセル",
      tone: "danger"
    });
    if (!confirmed) {
      return false;
    }

    try {
      this.app.eventsLoadingTracker.begin(`イベント「${label}」を削除しています…`);
      
      // 日程と、日程ごとの質問フォーム共通リンクの token を取得
      const [schedulesSnapshot, scheduleTokensSnapshot] = await Promise.all([
        get(ref(database, questionIntakeSchedulesPath(trimmedEventId))),
        get(ref(database, questionIntakeScheduleTokensPath(trimmedEventId)))
      ]);

      const schedulesBranch = schedulesSnapshot.exists() ? schedulesSnapshot.val() : {};
      const scheduleTokensBranch = scheduleTokensSnapshot.exists() ? scheduleTokensSnapshot.val() : {};
      const tokensToRemove =
        scheduleTokensBranch && typeof scheduleTokensBranch === "object" ? Object.values(scheduleTokensBranch) : [];

      const updates = {
        [questionIntakeEventPath(trimmedEventId)]: null,
        [questionIntakeScheduleTokensPath(trimmedEventId)]: null
      };
      
      // 各スケジュールを個別に削除（セキュリティルールに準拠）
      if (schedulesBranch && typeof schedulesBranch === "object") {
        const scheduleIds = Object.keys(schedulesBranch);
        scheduleIds.forEach((scheduleId) => {
          const trimmedScheduleId = String(scheduleId || "").trim();
          if (trimmedScheduleId) {
            updates[questionIntakeSchedulePath(trimmedEventId, trimmedScheduleId)] = null;
          }
        });
      }
      
      // 空文字列のトークンを除外して、不正なパスが生成されるのを防ぐ
      tokensToRemove.forEach((token) => {
        const trimmedToken = String(token || "").trim();
        if (trimmedToken) {
          updates[questionIntakeTokenPath(trimmedToken)] = null;
        }
      });

      await update(ref(database), updates);
      // イベント本体を消したあとで、ほかの場所に残るデータを消す。
      // 失敗してもイベントの削除は済んでいるので、記録して知らせるだけにする。
      const cleanedUp = await this.deleteEventRelatedData(trimmedEventId, tokensToRemove);
      if (reload) {
        await this.app.loadEvents();
        this.app.showAlert(
          cleanedUp
            ? `イベント「${label}」を削除しました。`
            : `イベント「${label}」を削除しました。GL の応募などの関連データの一部は削除できませんでした。`,
          { tone: cleanedUp ? "success" : "warning" }
        );
      }
      return true;
    } catch (error) {
      throw new Error(error?.message || "イベントの削除に失敗しました。");
    } finally {
      this.app.eventsLoadingTracker.end();
    }
  }

  /**
   * イベントに紐づくデータ（GL・GL の割り当て・質問・質問の状態・表示用データ）を削除する
   * @param {string} eventId
   * @param {string[]} questionTokens イベントの質問フォームのリンク（token）。この token から投稿された質問を削除する
   * @returns {Promise<boolean>} すべて削除できた場合は true
   */
  async deleteEventRelatedData(eventId, questionTokens = []) {
    try {
      const hasTokens = questionTokens.some((token) => String(token || "").trim());
      const [glConfigSnapshot, glApplicationsSnapshot, glAssignmentsSnapshot, renderSnapshot, normalQuestions] =
        await Promise.all([
          get(ref(database, glEventConfigPath(eventId))),
          get(ref(database, glApplicationsPath(eventId))),
          get(ref(database, glAssignmentsPath(eventId))),
          get(ref(database, renderEventPath(eventId))),
          hasTokens ? getNormalQuestionsByTokens(questionTokens) : Promise.resolve(null)
        ]);
      const updates = buildEventCleanupUpdates({
        eventId,
        glConfig: glConfigSnapshot.exists() ? glConfigSnapshot.val() : null,
        glApplications: glApplicationsSnapshot.exists() ? glApplicationsSnapshot.val() : null,
        glAssignments: glAssignmentsSnapshot.exists() ? glAssignmentsSnapshot.val() : null,
        renderBranch: renderSnapshot.exists() ? renderSnapshot.val() : null,
        questionTokens,
        normalQuestions
      });
      await update(ref(database), updates);
      return true;
    } catch (error) {
      logError("Failed to delete event related data", { eventId, error });
      return false;
    }
  }

  /**
   * イベントアクションパネルの状態を更新する
   * app.js に委譲（段階的移行のため）
   */
  updateEventActionPanelState() {
    this.app.uiRenderer.updateEventActionPanelState();
  }

  /**
   * 選択されたイベントを取得する
   * @returns {Object|null} 選択されたイベント、または null
   */
  getSelectedEvent() {
    if (!this.selectedEventId) return null;
    return this.events.find((event) => event.id === this.selectedEventId) || null;
  }
}

