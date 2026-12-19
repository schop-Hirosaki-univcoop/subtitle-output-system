// channel-manager.js: チャンネルとスケジュール管理を担当します。
import { normalizeScheduleId, getRenderStatePath, buildScheduleKey, extractScheduleKeyParts } from "../shared/channel-paths.js";
import { isDisplayAssetMissing } from "./display-status.js";
import { auth, onValue, getRenderRef } from "../shared/firebase/client.js";
import { error as logDisplayLinkError } from "../shared/display-link-logger.js";
import { parseActiveSchedule, parseLockResponse } from "../shared/schedule-conflict.js";
import { GAS_ACTIONS } from "../shared/gas-actions.js";
import * as Display from "./display.js";
import * as Questions from "./questions.js";
import * as SideTelop from "./panels/side-telop-panel.js";
import {
  resolveActiveChannel,
  resolveCurrentScheduleKey,
  resolveDisplayAssignment,
  resolveScheduleLabel as resolveScheduleLabelFor,
  describeChannelAssignment as describeChannelAssignmentFor,
  hasChannelMismatch as hasChannelMismatchFor
} from "../../src/lib/operator-channel.js";

// ディスプレイ未割り当て時の自動設定を、同じ日程で再試行するまでの間隔
const AUTO_LOCK_RETRY_MS = 15_000;

/**
 * チャンネル管理クラス
 * チャンネルとスケジュールの管理を担当します。
 */
export class ChannelManager {
  constructor(app) {
    this.app = app;
  }

  /** チャンネルの関数（src/lib/operator-channel.js）に渡すもの */
  view() {
    return { state: this.app.state, pageContext: this.app.pageContext };
  }

  /** src/lib/operator-channel.js の resolveActiveChannel */
  getActiveChannel() {
    return resolveActiveChannel(this.view());
  }

  /** src/lib/operator-channel.js の resolveCurrentScheduleKey */
  getCurrentScheduleKey() {
    return resolveCurrentScheduleKey(this.view());
  }

  /** src/lib/operator-channel.js の resolveDisplayAssignment */
  getDisplayAssignment() {
    return resolveDisplayAssignment(this.view());
  }

  /** src/lib/operator-channel.js の resolveScheduleLabel */
  resolveScheduleLabel(scheduleKey, fallbackLabel = "", fallbackScheduleId = "") {
    return resolveScheduleLabelFor(this.view(), scheduleKey, fallbackLabel, fallbackScheduleId);
  }

  /** src/lib/operator-channel.js の describeChannelAssignment */
  describeChannelAssignment() {
    return describeChannelAssignmentFor(this.view());
  }

  /** src/lib/operator-channel.js の hasChannelMismatch */
  hasChannelMismatch() {
    return hasChannelMismatchFor(this.view());
  }

  /**
   * displayセッションの割当変更をローカルstateに反映します。
   * レンダリングの更新とpresence評価を適宜行います。
   * @param {object|null} assignment
   */
  applyAssignmentLocally(assignment) {
    if (!assignment || typeof assignment !== "object") {
      return;
    }
    let eventId = String(assignment.eventId || "").trim();
    let scheduleId = String(assignment.scheduleId || "").trim();
    // 完全正規化: scheduleLabelは参照先から取得（既存データとの互換性のため、assignmentから直接取得をフォールバックとして使用）
    const fallbackScheduleLabel = String(assignment.scheduleLabel || "").trim();
    const rawScheduleKey = String(assignment.scheduleKey || "").trim();
    const parsedKey = extractScheduleKeyParts(rawScheduleKey);
    if (!eventId && parsedKey.eventId) {
      eventId = parsedKey.eventId;
    }
    if (!scheduleId && parsedKey.scheduleId) {
      scheduleId = parsedKey.scheduleId;
    }
    // 現在選択中のイベントと一致しない場合は適用しない
    const activeEventId = (this.app.state?.activeEventId || "");
    if (activeEventId && eventId && eventId !== activeEventId) {
      // 別のイベントの割り当てのため、channelAssignmentをnullに設定
      this.app.state.channelAssignment = null;
      return;
    }
    const normalizedScheduleId = scheduleId ? normalizeScheduleId(scheduleId) : "";
    const canonicalScheduleKey = eventId && normalizedScheduleId ? buildScheduleKey(eventId, normalizedScheduleId) : "";
    const resolvedScheduleKey = rawScheduleKey || canonicalScheduleKey || (normalizedScheduleId || "");
    // 完全正規化: scheduleLabelは参照先から取得
    const resolvedScheduleLabel = resolvedScheduleKey
      ? this.resolveScheduleLabel(resolvedScheduleKey, fallbackScheduleLabel, normalizedScheduleId) || fallbackScheduleLabel || normalizedScheduleId
      : fallbackScheduleLabel || normalizedScheduleId;
    const enriched = {
      ...assignment,
      eventId,
      scheduleId,
      scheduleLabel: resolvedScheduleLabel,
      scheduleKey: resolvedScheduleKey,
      canonicalScheduleKey,
      canonicalScheduleId: normalizedScheduleId
    };
    const nextSession = {
      ...(this.app.state.displaySession || {}),
      assignment: enriched,
      eventId,
      scheduleId,
      scheduleLabel: resolvedScheduleLabel,
      scheduleKey: resolvedScheduleKey,
      canonicalScheduleKey,
      canonicalScheduleId: normalizedScheduleId
    };
    this.app.state.displaySession = nextSession;
    // イベントが選択されていない場合はnullに設定
    this.app.state.channelAssignment = activeEventId && eventId === activeEventId ? enriched : null;
    this.app.state.autoLockAttemptKey = "";
    this.app.state.autoLockAttemptAt = 0;
    SideTelop.syncSideTelopToChannel(this.app);
  }

  /**
   * 現在選択中のイベント/日程を送出端末にロックさせます。
   * サイレントモードや自動ロック時の挙動をオプションで制御します。
   * @param {string} eventId
   * @param {string} scheduleId
   * @param {string} scheduleLabel
   * @param {{ silent?: boolean, autoLock?: boolean, takeover?: boolean }} options
   *   takeover: 利用者が明示的に「固定」を押した場合のみ true。画面に表示中の割り当てを前提に引き継ぐ。
   *   それ以外（自動）は「割り当て無し」を前提に送るため、他人の割り当ては上書きしない。
   * @returns {Promise<object|null>}
   */
  async lockDisplayToSchedule(eventId, scheduleId, scheduleLabel, options = {}) {
    const normalizedEvent = String(eventId || "").trim();
    const normalizedSchedule = String(scheduleId || "").trim();
    const label = String(scheduleLabel || "").trim();
    const silent = options?.silent === true;
    const takeover = options?.takeover === true;
    if (isDisplayAssetMissing(this.app.state.displayAsset)) {
      const message = "ディスプレイのページ（display.html）が配置されていないため固定できません。";
      if (!silent) {
        this.app.toast(message, "error");
      }
      return;
    }
    if (!normalizedEvent) {
      const message = "イベントが選択されていないため固定できません。";
      if (!silent) {
        this.app.toast(message, "error");
      }
      return;
    }
    if (!normalizedSchedule) {
      const message = "日程が選択されていないため固定できません。";
      if (!silent) {
        this.app.toast(message, "error");
      }
      return;
    }
    if (this.app.state.isChannelLocking) {
      return;
    }
    this.app.state.isChannelLocking = true;
    try {
      const knownAssignment = parseActiveSchedule(this.app.state?.channelAssignment || this.getDisplayAssignment());
      const expectedScheduleKey =
        takeover && knownAssignment && knownAssignment.eventId === normalizedEvent ? knownAssignment.scheduleKey : "";
      const response = await this.app.api.apiPost({
        action: GAS_ACTIONS.LOCK_DISPLAY_SCHEDULE,
        eventId: normalizedEvent,
        scheduleId: normalizedSchedule,
        scheduleLabel: label,
        operatorName: String(this.app.operatorIdentity?.displayName || "").trim(),
        expectedScheduleKey
      });
      if (parseLockResponse(response).ok === false) {
        // 先に別の割り当てがあった。上書きせず、最新の割り当てに従う（判断はイベント管理画面のダイアログで行う）
        const current = response && response.assignment ? response.assignment : null;
        if (current) {
          this.applyAssignmentLocally(current);
        }
        if (!silent) {
          this.app.toast("直前に別のオペレーターがディスプレイの日程を設定しました。最新の状態を確認してください。", "error");
        }
        return null;
      }
      const normalizedScheduleId = normalizeScheduleId(normalizedSchedule);
      const fallbackLabel =
        label ||
        (normalizedScheduleId === "__default_schedule__"
          ? "未選択"
          : normalizedSchedule || normalizedScheduleId || normalizedEvent);
      const canonicalScheduleKey = buildScheduleKey(normalizedEvent, normalizedScheduleId);
      const fallbackAssignment = {
        eventId: normalizedEvent,
        scheduleId: normalizedScheduleId,
        scheduleLabel: fallbackLabel,
        scheduleKey: canonicalScheduleKey,
        canonicalScheduleKey,
        canonicalScheduleId: normalizedScheduleId,
        lockedAt: Date.now(),
        lockedByUid: String(this.app.operatorIdentity?.uid || auth.currentUser?.uid || "").trim(),
        lockedByEmail: String(this.app.operatorIdentity?.email || "").trim(),
        lockedByName:
          String(this.app.operatorIdentity?.displayName || "").trim() ||
          String(this.app.operatorIdentity?.email || "").trim()
      };
      const appliedAssignment = response && response.assignment ? response.assignment : fallbackAssignment;
      this.applyAssignmentLocally(appliedAssignment);
      const committedEventId = String(appliedAssignment?.eventId || normalizedEvent).trim();
      const committedScheduleId = normalizeScheduleId(appliedAssignment?.scheduleId || normalizedScheduleId);
      const committedLabel =
        String(appliedAssignment?.scheduleLabel || "").trim() || fallbackLabel || committedScheduleId;
      const committedKey = committedEventId && committedScheduleId ? buildScheduleKey(committedEventId, committedScheduleId) : "";
      if (this.app.state) {
        this.app.state.committedScheduleId = committedScheduleId;
        this.app.state.committedScheduleLabel = committedLabel;
        this.app.state.committedScheduleKey = committedKey;
      }
      this.app.pageContext = {
        ...(this.app.pageContext || {}),
        eventId: committedEventId,
        scheduleId: committedScheduleId,
        scheduleKey: committedKey,
        scheduleLabel: committedLabel,
        selectionConfirmed: true
      };
      Questions.updateScheduleContext(this.app, { selectionConfirmed: true });
      const summary = this.describeChannelAssignment();

      
      if (!silent) {
        this.app.toast(summary ? `${summary}に固定しました。` : "ディスプレイのチャンネルを固定しました。", "success");
      }
      this.app.state.autoLockAttemptKey = "";
      this.app.state.autoLockAttemptAt = 0;
      return appliedAssignment;
    } catch (error) {
      logDisplayLinkError("Failed to lock display schedule", {
        eventId: normalizedEvent || null,
        scheduleId: normalizeScheduleId(normalizedSchedule) || null,
        error
      });
      const message = error?.message || "日程の固定に失敗しました。";
      if (!silent) {
        this.app.toast(message, "error");
      }
    } finally {
      this.app.state.isChannelLocking = false;
      this.evaluateScheduleConflict();
    }
  }

  /**
   * presence情報と割当を照合し、衝突ダイアログの表示や自動ロックを制御します。
   */
  evaluateScheduleConflict() {
    // 日程の競合の判断とダイアログは、イベント管理画面（src/events/schedule-conflict.js）が担当する。
    // ここでは「ディスプレイに割り当てが無いとき、自分の日程を設定する」ことだけを行う。
    // GAS には「割り当て無し」を前提として送るので、先に誰かが設定していたら上書きしない（docs/schedule-conflict.md）。
    if (this.app.state?.selectionConfirmed !== true) {
      return;
    }
    const eventId = (this.app.state?.activeEventId || "");
    if (!eventId || this.app.state.isChannelLocking) {
      return;
    }
    const assignment = parseActiveSchedule(this.app.state?.channelAssignment || this.getDisplayAssignment());
    if (assignment && assignment.eventId === eventId) {
      return;
    }
    if (!this.app.displayMonitor.isOnline()) {
      return;
    }
    const scheduleKey = this.getCurrentScheduleKey();
    const { scheduleId } = extractScheduleKeyParts(scheduleKey);
    if (!scheduleId) {
      return;
    }
    const now = Date.now();
    const attemptKey = String(this.app.state.autoLockAttemptKey || "");
    const attemptAt = Number(this.app.state.autoLockAttemptAt || 0);
    if (attemptKey === scheduleKey && attemptAt && now - attemptAt < AUTO_LOCK_RETRY_MS) {
      return;
    }
    this.app.state.autoLockAttemptKey = scheduleKey;
    this.app.state.autoLockAttemptAt = now;
    const label = this.resolveScheduleLabel(scheduleKey, this.app.state?.activeScheduleLabel, scheduleId);
    void this.lockDisplayToSchedule(eventId, scheduleId, label, { silent: true, autoLock: true });
  }

  /**
   * チャンネル購読を更新します。
   * アクティブなチャンネルに基づいてレンダリング状態の監視を開始または更新します。
   */
  refreshChannelSubscriptions() {
    // 選んでいるイベントが変わっていたら、そのイベントの質問を購読し直す（同じイベントなら何もしない）
    this.app.questionSource.setEvent((this.app.state?.activeEventId || ""));
    const { eventId, scheduleId } = this.getActiveChannel();
    // eventIdが必須のため、空の場合は購読を解除
    if (!eventId || !String(eventId).trim()) {
      if (this.app.renderUnsubscribe) {
        this.app.renderUnsubscribe();
        this.app.renderUnsubscribe = null;
      }
      this.app.currentRenderPath = null;
      this.app.uiRenderer.updateRenderAvailability(null);
      return;
    }
    let path;
    try {
      path = getRenderStatePath(eventId, scheduleId);
    } catch (error) {
      console.error("Failed to get render state path:", error);
      if (this.app.renderUnsubscribe) {
        this.app.renderUnsubscribe();
        this.app.renderUnsubscribe = null;
      }
      this.app.currentRenderPath = null;
      this.app.uiRenderer.updateRenderAvailability(null);
      return;
    }
    // イベントが変わった場合、セッション監視も更新する（複数イベントの同時操作に対応）
    this.app.displayMonitor.followActiveEvent();
    if (this.app.currentRenderPath !== path) {
      const normalizedEvent = String(eventId || "").trim();
      const normalizedSchedule = normalizeScheduleId(scheduleId || "");
    }
    if (this.app.currentRenderPath === path && this.app.renderUnsubscribe) {
      return;
    }
    if (this.app.renderUnsubscribe) {
      this.app.renderUnsubscribe();
      this.app.renderUnsubscribe = null;
    }
    this.app.currentRenderPath = path;
    this.app.uiRenderer.updateRenderAvailability(null);
    const channelRef = getRenderRef(eventId, scheduleId);
    this.app.renderUnsubscribe = onValue(
      channelRef,
      (snapshot) => Display.handleRenderUpdate(this.app, snapshot),
      (error) => {
        logDisplayLinkError("Render state monitor error", error);
      }
    );

    SideTelop.startSideTelopListener(this.app);
    this.app.presenceManager.refreshOperatorPresenceSubscription();
    this.evaluateScheduleConflict();
    
    // 日程変更時にquestionStatusの監視を更新
    if (typeof this.app.startQuestionStatusStream === "function") {
      this.app.startQuestionStatusStream();
    }
  }
}

