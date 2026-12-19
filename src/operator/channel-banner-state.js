// channel-banner-state.js: オペレーター画面のバナー（ChannelBanner.vue）の状態です。
// 中身は scripts/operator/ui-renderer.js の renderChannelBanner が入れ、出す文とボタンは下の computeChannelBanner で決める（Vue も DOM も使わない）。
import { reactive, inject } from "vue";

export const CHANNEL_BANNER_KEY = Symbol("channel-banner-actions");

export const channelBannerState = reactive({
  shown: false,
  status: { text: "ディスプレイの状態を確認しています…", alert: false },
  /** ディスプレイが表示している日程（無ければ —） */
  assignment: "—",
  lock: { label: "この日程に固定", disabled: true }
});

/**
 * バナーに出す文と「固定」のボタンを決めます。
 * @param {{
 *   shown: boolean,                // イベントを選んでいて、使える人か
 *   assetChecked: boolean,         // display.html があるか確かめ終わったか
 *   assetAvailable: boolean,       // display.html があるか
 *   renderOnline: boolean,         // ディスプレイの画面との接続
 *   displaySessionActive: boolean, // ディスプレイのセッションがあるか
 *   displayActive: boolean,        // ディスプレイが動いているか
 *   hasAssignment: boolean,        // このイベントの割り当てがあるか
 *   channelAligned: boolean,       // 割り当てが自分の日程と同じか
 *   assignmentSummary: string,     // 割り当ての説明（例「1日目（10:00〜12:00）」）
 *   canLock: boolean               // 固定できるか（日程を選んでいて、固定の途中でない）
 * }} input
 */
export function computeChannelBanner(input) {
  const {
    shown,
    assetChecked,
    assetAvailable,
    renderOnline,
    displaySessionActive,
    displayActive,
    hasAssignment,
    channelAligned,
    assignmentSummary = "",
    canLock
  } = input;
  const assetMissing = assetChecked && !assetAvailable;
  let status;
  if (assetMissing) {
    status = { text: "ディスプレイのページ（display.html）が見つかりません。", alert: true };
  } else if (!renderOnline) {
    status = { text: "ディスプレイの画面との接続が切れています。", alert: true };
  } else if (!displaySessionActive) {
    status = { text: "ディスプレイが接続されていません。", alert: true };
  } else if (!hasAssignment) {
    status = { text: "ディスプレイの日程が未確定です。", alert: true };
  } else if (!channelAligned) {
    status = {
      text: assignmentSummary ? `ディスプレイは${assignmentSummary}に固定されています。` : "ディスプレイは別の日程に固定されています。",
      alert: true
    };
  } else {
    status = { text: "ディスプレイと日程が同期しています。", alert: false };
  }
  let lock;
  if (assetMissing) {
    lock = { label: "ページ未配置", disabled: true };
  } else if (displayActive && hasAssignment && channelAligned) {
    lock = { label: "固定済み", disabled: true };
  } else {
    lock = {
      label: displayActive && hasAssignment ? "この日程に切り替え" : "この日程に固定",
      disabled: !canLock
    };
  }
  return {
    shown: Boolean(shown),
    status,
    assignment: (hasAssignment && assignmentSummary) || "—",
    lock
  };
}

/** @returns {{ lock: () => void }} */
export function useChannelBannerActions() {
  return inject(CHANNEL_BANNER_KEY);
}
