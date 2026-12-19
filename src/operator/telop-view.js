// telop-view.js: テロップ操作の画面に出すもの（バナー・操作のバー・帯の送出の状況・オペレーターの選択状況）を、状態から computed で求めます。
// 決め方は channel-banner-state.js の computeChannelBanner・telop-controls-state.js の computeActionPanel などの純粋な関数。
import { computed } from "vue";
import { authState } from "../events/auth-state.js";
import { operatorState, operatorSession } from "./operator-state.js";
import { selectedRow, checkedVisibleUids } from "./question-list.js";
import { enabledDictionaryEntries } from "./dictionary.js";
import { renderClock } from "./render-monitor.js";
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
import { isDisplayAssetMissing } from "../lib/display-status.js";
import { formatOperatorName, formatRelative, normalizeUpdatedAt } from "../lib/operator-format.js";
import { lampOf, normalizeNowShowing, nowShowingSummary } from "../lib/now-showing.js";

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

/** 更新が無いと、帯のランプを少し古く見せるまでの時間 */
const STALE_AFTER_MS = 30_000;

const questionMaps = () => ({ questionsByUid: operatorState.questionsByUid, allQuestions: operatorState.allQuestions });
/** ディスプレイの表示の状態に出ている質問（名前と質問は、uid から質問を引く） */
const renderNowShowing = computed(() => normalizeNowShowing(operatorState.renderState?.nowShowing || null, questionMaps()));
/** ディスプレイに出ている質問（表示の状態が無ければ、セッションのもの） */
export const nowShowing = computed(
  () => renderNowShowing.value || normalizeNowShowing(operatorState.displaySession?.nowShowing || null, questionMaps())
);

/** 帯の送出の状況（TelopBand.vue）：ランプ・段階・オンエアの題と質問（ルビの HTML）・最後に更新した時刻 */
export const telopBand = computed(() => {
  const updatedAt = normalizeUpdatedAt(operatorState.renderState?.updatedAt) || 0;
  const age = updatedAt ? renderClock.value - updatedAt : 0;
  return {
    ...lampOf(operatorState.renderState?.phase),
    ...nowShowingSummary(renderNowShowing.value, enabledDictionaryEntries.value),
    updated: updatedAt ? `${new Date(updatedAt).toLocaleTimeString("ja-JP", { hour12: false })}（${formatRelative(updatedAt)}）` : "—",
    stale: Boolean(updatedAt) && Number.isFinite(age) && age >= STALE_AFTER_MS
  };
});

/** 操作のバー（TelopActionBar.vue）に出すもの・押せるもの */
export const actionPanel = computed(() => {
  const selection = selectedRow.value;
  const showing = nowShowing.value;
  return computeActionPanel({
    assetMissing: isDisplayAssetMissing(operatorState.displayAsset),
    renderOnline: operatorState.renderChannelOnline !== false,
    sessionActive: !!operatorState.isDisplaySessionActive,
    displayOnline: displayOnline.value,
    channelAligned: !channelMismatch.value,
    channelSummary: channelMismatch.value ? describeChannelAssignment(view()) : "",
    checkedCount: checkedVisibleUids.value.length,
    selection: selection
      ? { uid: String(selection.uid || "").trim(), name: formatOperatorName(selection.name) || "—", isAnswered: !!selection.isAnswered }
      : null,
    nowShowingUid: showing && typeof showing.uid !== "undefined" ? String(showing.uid || "").trim() : ""
  });
});
