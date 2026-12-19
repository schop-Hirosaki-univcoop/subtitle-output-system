// schedules-panel-state.js: 日程の管理パネル（SchedulesPanel.vue）の状態です。
// 一覧と選択の表示は、選んでいるもの（selection-state.js）から computed で求める。読み込み中・再読み込み中・コピーは app が書く。
import { reactive, inject, computed } from "vue";
import { selectionState, eventSchedules } from "./selection-state.js";
import { authState } from "./auth-state.js";
import { formatScheduleRange } from "../../scripts/shared/schedule-range.js";
import { selectionIds } from "./list-selection.js";

export const SCHEDULES_PANEL_KEY = Symbol("schedules-panel-actions");

export const schedulesPanelState = reactive({
  /** 一覧を一度描いたか（読み込む前に「まだ登録されていません」を出さないため） */
  ready: false,
  get items() {
    return schedulesPanelView.value.items;
  },
  /** 選択中（サイドバーや次のステップが使う） */
  get selectedId() {
    return schedulesPanelView.value.selectedId;
  },
  /** 選ばれているものすべて（選択中を先頭に。list-selection.js） */
  get selectedIds() {
    return schedulesPanelView.value.selectedIds;
  },
  get selectedLabel() {
    return schedulesPanelView.value.selectedLabel;
  },
  get canAdd() {
    return schedulesPanelView.value.canAdd;
  },
  get canRefresh() {
    return schedulesPanelView.value.canRefresh;
  },
  refreshing: false,
  /** テロップ操作に使っている日程の名前（なければ空） */
  get committedLabel() {
    return schedulesPanelView.value.committedLabel;
  },
  /** 「日程を選んでください」の案内。highlight は選ぶよう促したとき（ui-renderer.js）に少しの間だけ光らせる */
  selectionNote: {
    get visible() {
      return schedulesPanelView.value.selectionNoteVisible;
    },
    highlight: false
  },
  loading: { active: false, message: "" },
  /** 質問フォームの URL のコピー */
  linkCopy: { busy: false, copied: false }
});


const toTime = (schedule) => {
  const start = schedule.startAt || (schedule.date ? Date.parse(schedule.date) : 0) || 0;
  const value = typeof start === "number" ? start : Date.parse(start);
  return Number.isFinite(value) ? value : 0;
};

/**
 * 日程の一覧と、ボタンの押せる・押せないを決めます（Vue も DOM も使わない）。
 * @param {{
 *   schedules: Array<{ id: string, label?: string, startAt?: string, endAt?: string, date?: string, location?: string }>,
 *   selectedScheduleId: string, batchIds: Iterable<string>, signedIn: boolean, hasEvent: boolean,
 *   committedId?: string, committedLabel?: string
 * }} input
 */
export function computeSchedulesPanel({
  schedules,
  selectedScheduleId,
  batchIds,
  signedIn,
  hasEvent,
  committedId = "",
  committedLabel = ""
}) {
  const list = Array.isArray(schedules) ? schedules : [];
  const sorted = [...list].sort((a, b) => toTime(a) - toTime(b));
  const selected = list.find((schedule) => schedule.id === selectedScheduleId) || null;
  const committed = committedId ? list.find((schedule) => schedule.id === committedId) || null : null;
  return {
    items: sorted.map((schedule) => {
      const parts = [];
      const range = formatScheduleRange(schedule.startAt, schedule.endAt);
      if (range) parts.push(range);
      const location = String(schedule.location || "").trim();
      if (location) parts.push(`会場 ${location}`);
      return {
        id: schedule.id,
        name: schedule.label || schedule.id,
        meta: parts.join(" / "),
        badge: committedId && schedule.id === committedId ? "テロップ操作中" : ""
      };
    }),
    selectedId: selected ? selected.id : "",
    selectedLabel: selected ? selected.label || selected.id : "",
    selectedIds: selectionIds(selected ? selected.id : "", batchIds).filter((id) => list.some((schedule) => schedule.id === id)),
    canAdd: Boolean(signedIn) && Boolean(hasEvent),
    canRefresh: Boolean(signedIn) && Boolean(hasEvent),
    committedLabel: committedId ? committedLabel || committed?.label || committedId : "",
    selectionNoteVisible: Boolean(hasEvent) && !selected && list.length > 0
  };
}

/**
 * @returns {{
 *   addSchedule: () => void, refreshSchedules: () => void,
 *   selectSchedule: (id: string) => void, confirmSchedule: (id: string) => void,
 *   toggleSelected: (id: string, selected: boolean) => void,
 *   editSelected: () => void, deleteSelected: () => void, deleteSelection: () => void,
 *   copyQuestionLink: () => void
 * }}
 */
export function useSchedulesPanelActions() {
  return inject(SCHEDULES_PANEL_KEY);
}

const schedulesPanelView = computed(() =>
  computeSchedulesPanel({
    schedules: eventSchedules.value,
    selectedScheduleId: selectionState.selectedScheduleId,
    batchIds: selectionState.scheduleBatch,
    signedIn: Boolean(authState.user),
    hasEvent: Boolean(selectionState.selectedEventId),
    committedId: selectionState.committedScheduleId,
    committedLabel: selectionState.committedScheduleLabel
  })
);
