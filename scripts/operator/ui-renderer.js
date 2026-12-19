// ui-renderer.js: UI描画を担当します。
import { auth } from "./firebase.js";
import { channelPresenceState, buildChannelPresenceGroups } from "../../src/operator/channel-presence-state.js";

/**
 * UI描画クラス
 * UI要素の描画と更新を担当します。
 */
export class UIRenderer {
  constructor(app) {
    this.app = app;
  }

  /**
   * チャンネルバナーを描画します。
   * ディスプレイの状態、割り当て情報、ロックボタンの状態を更新します。
   */
  renderChannelBanner() {
    const banner = this.app.dom.channelBanner;
    if (!banner) {
      return;
    }
    const eventId = String(this.app.state?.activeEventId || "").trim();
    if (!eventId || !this.app.isAuthorized) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    const statusEl = this.app.dom.channelStatus;
    const assignmentEl = this.app.dom.channelAssignment;
    const lockButton = this.app.dom.channelLockButton;
    const displaySessionActive = !!this.app.state.isDisplaySessionActive;
    const renderOnline = this.app.state.renderChannelOnline !== false;
    const displayActive = this.app.isDisplayOnline();
    // activeEventIdが空の場合は、getDisplayAssignment()を呼ばずにnullにする
    // これにより、イベントを選んでいない状態で古いassignmentが表示されることを防ぐ
    const rawAssignment = eventId ? (this.app.state?.channelAssignment || this.app.getDisplayAssignment()) : null;
    // 現在選択中のイベントとディスプレイの割り当てのイベントが一致する場合のみ表示
    // これにより、イベントを選んでいないのに別のイベントの情報が表示されることを防ぐ
    const assignment = rawAssignment && String(rawAssignment.eventId || "").trim() === eventId ? rawAssignment : null;
    
    // デバッグログ: assignmentの取得状況を確認
    const channelAligned = !this.app.hasChannelMismatch();
    const assetChecked = this.app.state.isDisplayAssetChecked === true;
    const assetAvailable = this.app.state.displayAssetAvailable !== false;
    let statusText = "";
    let statusClass = "channel-banner__status";
    if (assetChecked && !assetAvailable) {
      statusText = "ディスプレイのページ（display.html）が見つかりません。";
      statusClass += " is-alert";
    } else if (!renderOnline) {
      statusText = "ディスプレイの画面との接続が切れています。";
      statusClass += " is-alert";
    } else if (!displaySessionActive) {
      statusText = "ディスプレイが接続されていません。";
      statusClass += " is-alert";
    } else if (!assignment || !assignment.eventId) {
      statusText = "ディスプレイの日程が未確定です。";
      statusClass += " is-alert";
    } else if (!channelAligned) {
      const summary = this.app.describeChannelAssignment();
      statusText = summary ? `ディスプレイは${summary}に固定されています。` : "ディスプレイは別の日程に固定されています。";
      statusClass += " is-alert";
    } else {
      statusText = "ディスプレイと日程が同期しています。";
    }
    if (statusEl) {
      statusEl.className = statusClass;
      statusEl.textContent = statusText;
    }
    if (assignmentEl) {
      // assignmentがnullの場合は空文字列を表示
      const summary = assignment ? this.app.describeChannelAssignment() : "";
      assignmentEl.textContent = summary || "—";
    }
    
    if (lockButton) {
      if (assetChecked && !assetAvailable) {
        lockButton.textContent = "ページ未配置";
        lockButton.disabled = true;
      } else {
        const { eventId: activeEventId, scheduleId } = this.app.getActiveChannel();
        const canLock =
          displayActive &&
          !!String(activeEventId || "").trim() &&
          !!String(scheduleId || "").trim() &&
          !this.app.state.isChannelLocking;
        if (displayActive && assignment && assignment.eventId && channelAligned) {
          lockButton.textContent = "固定済み";
          lockButton.disabled = true;
        } else {
          lockButton.textContent = assignment && assignment.eventId ? "この日程に切り替え" : "この日程に固定";
          lockButton.disabled = !canLock;
        }
        if (!displayActive) {
          lockButton.textContent = "この日程に固定";
        }
      }
    }
    this.renderChannelPresenceList();
  }

  /**
   * このイベントで、誰がどの日程を開いているかの一覧を新しくします（描くのは ChannelPresenceList.vue）。
   */
  renderChannelPresenceList() {
    const presence = this.app.state?.operatorPresenceByUser;
    channelPresenceState.groups = buildChannelPresenceGroups({
      presence: presence instanceof Map ? presence : null,
      eventId: this.app.state?.activeEventId,
      selfUid: this.app.operatorIdentity?.uid || auth.currentUser?.uid,
      selfSessionId: this.app.operatorPresenceSessionId,
      currentKey: this.app.getCurrentScheduleKey(),
      deriveKey: (eventId, value, entryId) => this.app.derivePresenceScheduleKey(eventId, value, entryId),
      resolveLabel: (key, label, scheduleId) => this.app.resolveScheduleLabel(key, label, scheduleId)
    });
  }

  /**
   * レンダリングチャンネルの到達状況を更新し、UIへ反映します。
   * @param {boolean|null|undefined} status
   */
  updateRenderAvailability(status) {
    if (!this.app.state) {
      return;
    }
    const sessionActive = this.app.state.isDisplaySessionActive === true;
    const snapshotActive = this.app.displaySessionStatusFromSnapshot === true;
    let normalized = status === true ? true : status === false ? false : null;
    if (normalized === false && (sessionActive || snapshotActive)) {
      normalized = null;
    }
    if (this.app.state.renderChannelOnline === normalized) {
      return;
    }
    this.app.state.renderChannelOnline = normalized;
    if (typeof this.app.refreshActionPanel === "function") {
      this.app.refreshActionPanel();
    }
    this.renderChannelBanner();
  }
}
