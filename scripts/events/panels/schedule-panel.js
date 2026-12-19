// schedule-panel.js: 日程管理パネルの実装です。
// 日程の作成、編集、削除、一覧表示を担当します。

import {
  database,
  ref,
  get,
  update,
  getNormalQuestionsByTokens
} from "../../shared/firebase/client.js";
import { logError, formatDateTimeLocal } from "../helpers.js";
import { ensureString } from "../../shared/text.js";
import { normalizeDateInputValue } from "../../../src/events/schedule-dialog-state.js";
import { generateShortId, normalizeKey } from "../../shared/admin-utils.js";
import { buildScheduleCleanupUpdates } from "./event-cleanup.js";
import {
  questionIntakeEventPath,
  questionIntakeSchedulePath,
  questionIntakeScheduleTokenPath,
  questionIntakeTokenPath,
  activeSchedulePath,
  glScheduleAssignmentsPath
} from "../../shared/rtdb-paths.js";

/**
 * 日時文字列から時刻部分を抽出します。
 * @param {unknown} value - 日時文字列
 * @returns {string}
 */
function extractTimePart(value) {
  const text = ensureString(value).trim();
  if (!text) {
    return "";
  }
  const match = text.match(/(\d{2}:\d{2})/);
  return match ? match[1] : "";
}

/**
 * 日程管理パネルのマネージャークラス
 * EventAdminApp から日程管理機能を分離したモジュール
 */
export class SchedulePanelManager {
  // 選択状態の正本は EventStateManager（app.stateManager）。ここでは同じ値を読み書きするだけ。
  get schedules() {
    return this.app.stateManager.schedules;
  }

  set schedules(value) {
    this.app.stateManager.schedules = value;
  }

  get selectedScheduleId() {
    return this.app.stateManager.selectedScheduleId;
  }

  set selectedScheduleId(value) {
    this.app.stateManager.selectedScheduleId = value;
  }

  get scheduleBatchSet() {
    return this.app.stateManager.scheduleBatchSet;
  }

  set scheduleBatchSet(value) {
    this.app.stateManager.scheduleBatchSet = value;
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
   * 日程一覧を描画する（Vue の SchedulesPanel.vue が描く。ここでは状態を合わせるだけ）
   */
  renderScheduleList() {
    this.app.renderScheduleList();
  }

  /**
   * 日程を選択する
   * @param {string} scheduleId - 選択する日程ID
   */
  selectSchedule(scheduleId) {
    // app.js の selectSchedule を呼び出す（段階的移行のため）
    this.app.selectSchedule(scheduleId);
  }

  /**
   * 日程を作成する
   * @param {Object} payload - 日程データ（label, location, date, start, end）
   * @returns {Promise<string>} 作成された日程ID
   */
  async createSchedule(payload) {
    const eventId = this.app.selectedEventId;
    if (!eventId) {
      throw new Error("イベントを選択してください。");
    }

    const { label, location, date, startValue, endValue, recruitGl } = this.resolveScheduleFormValues(payload);
    let scheduleId = generateShortId("sch_");
    const existingIds = new Set(this.schedules.map((schedule) => schedule.id));
    while (existingIds.has(scheduleId)) {
      scheduleId = generateShortId("sch_");
    }

    const now = Date.now();
    this.app.scheduleLoadingTracker.begin("日程を保存しています…");
    try {
      // 日程の追加とイベントの更新日時を1回の書き込みにする（片方だけ書かれた状態を残さない）
      await update(ref(database), {
        [questionIntakeSchedulePath(eventId, scheduleId)]: {
          label,
          location,
          date,
          startAt: startValue,
          endAt: endValue,
          recruitGl,
          createdAt: now,
          updatedAt: now
        },
        [`${questionIntakeEventPath(eventId)}/updatedAt`]: now
      });

      await this.app.loadEvents();
      this.app.selectSchedule(scheduleId);
    } finally {
      this.app.scheduleLoadingTracker.end();
    }
    return scheduleId;
  }

  /**
   * 日程を更新する
   * @param {string} scheduleId - 更新する日程ID
   * @param {Object} payload - 日程データ（label, location, date, start, end）
   */
  async updateSchedule(scheduleId, payload) {
    const eventId = this.app.selectedEventId;
    if (!eventId) {
      throw new Error("イベントを選択してください。");
    }
    if (!scheduleId) {
      throw new Error("日程IDが不明です。");
    }

    const { label, location, date, startValue, endValue, recruitGl } = this.resolveScheduleFormValues(payload);
    const now = Date.now();
    this.app.scheduleLoadingTracker.begin("日程を更新しています…");
    try {
      const schedulePath = questionIntakeSchedulePath(eventId, scheduleId);
      await update(ref(database), {
        [`${schedulePath}/label`]: label,
        [`${schedulePath}/location`]: location,
        [`${schedulePath}/date`]: date,
        [`${schedulePath}/startAt`]: startValue,
        [`${schedulePath}/endAt`]: endValue,
        [`${schedulePath}/recruitGl`]: recruitGl,
        [`${schedulePath}/updatedAt`]: now,
        [`${questionIntakeEventPath(eventId)}/updatedAt`]: now
      });

      await this.app.loadEvents();
      this.app.selectSchedule(scheduleId);
    } finally {
      this.app.scheduleLoadingTracker.end();
    }
  }

  /**
   * 日程を削除する
   * @param {Object} schedule - 削除する日程オブジェクト
   */
  /**
   * 日程を削除する
   * @param {Object} schedule
   * @param {{ confirm?: boolean, reload?: boolean }} [options]
   *   confirm: 削除前に確認する（一括削除では呼び出し側でまとめて確認するため false）
   *   reload: 削除後に一覧を読み直す（一括削除では最後に1回だけ行うため false）
   * @returns {Promise<boolean>} 削除した場合は true、確認でキャンセルされた場合は false
   */
  async deleteSchedule(schedule, { confirm = true, reload = true } = {}) {
    const eventId = this.app.selectedEventId;
    // イベントIDが空文字列でないことを確認（空文字列だとルートパスへの更新となり権限エラーになる）
    if (!eventId || String(eventId).trim() === "") {
      throw new Error("イベントを選択してください。");
    }
    const trimmedEventId = String(eventId).trim();
    const scheduleId = schedule?.id;
    if (!scheduleId) {
      throw new Error("日程IDが不明です。");
    }
    const label = schedule?.label || scheduleId;

    const confirmed = !confirm || await this.app.confirm({
      title: "日程の削除",
      description: `日程「${label}」と、質問フォームのリンクを削除します。よろしいですか？`,
      confirmLabel: "削除する",
      cancelLabel: "キャンセル",
      tone: "danger"
    });

    if (!confirmed) {
      return false;
    }

    try {
      this.app.scheduleLoadingTracker.begin(`日程「${label}」を削除しています…`);
      
      // スケジュールIDが空文字列でないことを確認（空文字列だとルートパスへの更新となり権限エラーになる）
      const trimmedScheduleId = String(scheduleId || "").trim();
      if (!trimmedScheduleId) {
        throw new Error("日程IDが不明です。");
      }
      
      // 日程の質問フォーム共通リンクの token も一緒に削除する
      const tokenSnapshot = await get(
        ref(database, questionIntakeScheduleTokenPath(trimmedEventId, trimmedScheduleId))
      );
      const tokens = new Set();
      if (tokenSnapshot.exists()) {
        tokens.add(String(tokenSnapshot.val() || ""));
      }

      const now = Date.now();
      const updates = {
        [questionIntakeSchedulePath(trimmedEventId, trimmedScheduleId)]: null,
        [questionIntakeScheduleTokenPath(trimmedEventId, trimmedScheduleId)]: null,
        [`${questionIntakeEventPath(trimmedEventId)}/updatedAt`]: now
      };
      
      // 空文字列のトークンを除外して、不正なパスが生成されるのを防ぐ
      tokens.forEach((token) => {
        const trimmedToken = String(token || "").trim();
        if (trimmedToken) {
          updates[questionIntakeTokenPath(trimmedToken)] = null;
        }
      });

      await update(ref(database), updates);
      // 日程本体を消したあとで、ほかの場所に残るデータを消す。
      // 失敗しても日程の削除は済んでいるので、記録して知らせるだけにする。
      const cleanedUp = await this.deleteScheduleRelatedData(trimmedEventId, trimmedScheduleId, Array.from(tokens));
      if (!cleanedUp) {
        this.app.showAlert(`日程「${label}」を削除しました。表示用のデータや GL の割り当てなど、関連データの一部は削除できませんでした。`, { tone: "warning" });
      }
      if (reload) {
        await this.app.loadEvents();
        this.app.selectSchedule("");
      }
      return true;
    } catch (error) {
      throw new Error(error?.message || "日程の削除に失敗しました。");
    } finally {
      this.app.scheduleLoadingTracker.end();
    }
  }

  /**
   * 日程に紐づくデータ（表示用データ・GL の割り当てと設定・質問・質問の状態）を削除する
   * @param {string} eventId
   * @param {string} scheduleId
   * @param {string[]} questionTokens 日程の質問フォームのリンク（token）。この token から投稿された質問を削除する
   * @returns {Promise<boolean>} すべて削除できた場合は true
   */
  async deleteScheduleRelatedData(eventId, scheduleId, questionTokens = []) {
    try {
      const hasTokens = questionTokens.some((token) => String(token || "").trim());
      const [activeScheduleSnapshot, glAssignmentsSnapshot, normalQuestions] = await Promise.all([
        get(ref(database, activeSchedulePath(eventId))),
        get(ref(database, glScheduleAssignmentsPath(eventId, scheduleId))),
        hasTokens ? getNormalQuestionsByTokens(questionTokens) : Promise.resolve(null)
      ]);
      const activeSchedule = activeScheduleSnapshot.exists() ? activeScheduleSnapshot.val() : null;
      const updates = buildScheduleCleanupUpdates({
        eventId,
        scheduleId,
        activeSchedule,
        glAssignments: glAssignmentsSnapshot.exists() ? glAssignmentsSnapshot.val() : null,
        questionTokens,
        normalQuestions
      });
      await update(ref(database), updates);
      return true;
    } catch (error) {
      logError("Failed to delete schedule related data", { eventId, scheduleId, error });
      return false;
    }
  }

  /**
   * 日程アクションパネルの状態を更新する
   * app.js に委譲（段階的移行のため）
   */
  updateScheduleActionPanelState() {
    this.app.uiRenderer.updateScheduleActionPanelState();
  }

  /**
   * 選択された日程を取得する
   * @returns {Object|null} 選択された日程、または null
   */
  getSelectedSchedule() {
    if (!this.selectedScheduleId) return null;
    return this.schedules.find((schedule) => schedule.id === this.selectedScheduleId) || null;
  }

  /**
   * スケジュールフォームの値を解決します。
   * @param {object} payload - フォームデータ
   * @param {string} payload.label - 表示名
   * @param {string} payload.location - 場所
   * @param {string} payload.date - 日付
   * @param {string} payload.start - 開始時刻
   * @param {string} payload.end - 終了時刻
   * @param {boolean} [payload.recruitGl] - GL募集を行うかどうか（デフォルト: true）
   * @returns {object} 解決された値
   */
  resolveScheduleFormValues({ label, location, date, start, end, recruitGl = true }) {
    const trimmedLabel = normalizeKey(label || "");
    if (!trimmedLabel) {
      throw new Error("日程の表示名を入力してください。");
    }

    const normalizedLocation = ensureString(location).trim();

    const normalizedDate = normalizeDateInputValue(date);
    if (!normalizedDate) {
      throw new Error("日付を入力してください。");
    }

    const startTime = ensureString(start);
    const endTime = ensureString(end);
    if (!startTime || !endTime) {
      throw new Error("開始と終了の時刻を入力してください。");
    }

    const startDate = new Date(`${normalizedDate}T${startTime}`);
    const endDate = new Date(`${normalizedDate}T${endTime}`);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      throw new Error("開始・終了時刻の形式が正しくありません。");
    }

    if (endDate.getTime() <= startDate.getTime()) {
      endDate.setTime(endDate.getTime() + 24 * 60 * 60 * 1000);
    }

    const startValue = formatDateTimeLocal(startDate);
    const endValue = formatDateTimeLocal(endDate);

    const normalizedRecruitGl = Boolean(recruitGl);

    return {
      label: trimmedLabel,
      location: normalizedLocation,
      date: normalizedDate,
      startValue,
      endValue,
      recruitGl: normalizedRecruitGl
    };
  }
}

