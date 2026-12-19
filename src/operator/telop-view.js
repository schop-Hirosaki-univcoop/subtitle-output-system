// telop-view.js: テロップ操作の画面に出すもの（バナー・操作のバー・全選択・オペレーターの選択状況）を、状態から computed で求めます。
// 決め方は channel-banner-state.js の computeChannelBanner・telop-controls-state.js の computeActionPanel などの純粋な関数。
import { computed } from "vue";
import { authState } from "../events/auth-state.js";
import { operatorState, operatorSession } from "./operator-state.js";
import { questionListState, selectAllStateOf } from "./question-list-state.js";
import { computeChannelBanner } from "./channel-banner-state.js";
import { computeActionPanel } from "./telop-controls-state.js";
import { buildChannelPresenceGroups } from "./channel-presence-state.js";
import {
  resolveActiveChannel,
  resolveCurrentScheduleKey,
  resolveDisplayAssignment,
  resolveScheduleLabel,
  describeChannelAssignment,
  hasChannelMismatch
} from "../lib/operator-channel.js";
import { isDisplayAssetMissing } from "../../scripts/operator/display-status.js";
import { formatOperatorName } from "../../scripts/operator/utils.js";

/** チャンネルの関数に渡すもの（読むたびに状態を見張る） */
const view = () => ({ state: operatorState, pageContext: operatorSession.pageContext });

/** 扱っているイベント・日程 */
export const activeChannel = computed(() => resolveActiveChannel(view()));
/** 扱っている日程のキー */
export const currentScheduleKey = computed(() => resolveCurrentScheduleKey(view()));
/** ディスプレイの割り当てが、扱っている日程と違うか */
export const channelMismatch = computed(() => hasChannelMismatch(view()));

/** ディスプレイとつながっていて、送出の購読も切れていないか */
export const displayOnline = computed(() => !!operatorState.isDisplaySessionActive && operatorState.renderChannelOnline !== false);

/** 選んでいるイベントの割り当て（無ければ null） */
const eventAssignment = computed(() => {
  const eventId = operatorState.activeEventId || "";
  const raw = operatorState.channelAssignment || resolveDisplayAssignment(view());
  return raw && raw.eventId && String(raw.eventId).trim() === eventId ? raw : null;
});

/** バナー（ChannelBanner.vue） */
export const channelBanner = computed(() => {
  const shown = Boolean(operatorState.activeEventId && operatorSession.isAuthorized);
  const { eventId, scheduleId } = activeChannel.value;
  return computeChannelBanner({
    shown,
    assetMissing: isDisplayAssetMissing(operatorState.displayAsset),
    renderOnline: operatorState.renderChannelOnline !== false,
    displaySessionActive: !!operatorState.isDisplaySessionActive,
    displayActive: displayOnline.value,
    hasAssignment: Boolean(eventAssignment.value),
    channelAligned: !channelMismatch.value,
    assignmentSummary: eventAssignment.value ? describeChannelAssignment(view()) : "",
    canLock: displayOnline.value && !!String(eventId || "").trim() && !!String(scheduleId || "").trim() && !operatorState.isChannelLocking
  });
});

/** オペレーターの選択状況（ChannelPresenceList.vue） */
export const channelPresenceGroups = computed(() =>
  buildChannelPresenceGroups({
    presence: operatorState.operatorPresenceByUser instanceof Map ? operatorState.operatorPresenceByUser : null,
    eventId: operatorState.activeEventId,
    selfUid: operatorSession.operatorIdentity?.uid || authState.user?.uid,
    currentKey: currentScheduleKey.value,
    resolveLabel: (key, label, id) => resolveScheduleLabel(view(), key, label, id)
  })
);

/** 操作のバー（TelopActionBar.vue）に出すもの・押せるもの */
export const actionPanel = computed(() => {
  const selection = operatorState.selectedRowData;
  const nowShowing = operatorState.renderState?.nowShowing || operatorState.displaySession?.nowShowing || null;
  return computeActionPanel({
    assetMissing: isDisplayAssetMissing(operatorState.displayAsset),
    renderOnline: operatorState.renderChannelOnline !== false,
    sessionActive: !!operatorState.isDisplaySessionActive,
    displayOnline: displayOnline.value,
    channelAligned: !channelMismatch.value,
    channelSummary: channelMismatch.value ? describeChannelAssignment(view()) : "",
    checkedCount: questionListState.checkedUids.size,
    selection: selection
      ? { uid: String(selection.uid || "").trim(), name: formatOperatorName(selection.name) || "—", isAnswered: !!selection.isAnswered }
      : null,
    nowShowingUid: nowShowing && typeof nowShowing.uid !== "undefined" ? String(nowShowing.uid || "").trim() : ""
  });
});

/** 全選択のチェック（TelopSelectAll.vue） */
export const selectAllState = computed(() => selectAllStateOf());
