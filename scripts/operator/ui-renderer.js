// ui-renderer.js: UI描画を担当します。
import { auth } from "./firebase.js";
import { channelPresenceState, buildChannelPresenceGroups } from "../../src/operator/channel-presence-state.js";
import { channelBannerState, computeChannelBanner } from "../../src/operator/channel-banner-state.js";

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
    const eventId = String(this.app.state?.activeEventId || "").trim();
    const shown = Boolean(eventId && this.app.isAuthorized);
    if (!shown) {
      channelBannerState.shown = false;
      return;
    }
    // 選んでいるイベントの割り当てだけを出す（イベントを選ぶ前の古い割り当てや、別のイベントの割り当ては出さない）
    const rawAssignment = this.app.state?.channelAssignment || this.app.getDisplayAssignment();
    const assignment =
      rawAssignment && String(rawAssignment.eventId || "").trim() === eventId && rawAssignment.eventId ? rawAssignment : null;
    const displayActive = this.app.isDisplayOnline();
    const { eventId: activeEventId, scheduleId } = this.app.getActiveChannel();
    Object.assign(
      channelBannerState,
      computeChannelBanner({
        shown,
        assetChecked: this.app.state.isDisplayAssetChecked === true,
        assetAvailable: this.app.state.displayAssetAvailable !== false,
        renderOnline: this.app.state.renderChannelOnline !== false,
        displaySessionActive: !!this.app.state.isDisplaySessionActive,
        displayActive,
        hasAssignment: Boolean(assignment),
        channelAligned: !this.app.hasChannelMismatch(),
        assignmentSummary: assignment ? this.app.describeChannelAssignment() : "",
        canLock:
          displayActive &&
          !!String(activeEventId || "").trim() &&
          !!String(scheduleId || "").trim() &&
          !this.app.state.isChannelLocking
      })
    );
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
