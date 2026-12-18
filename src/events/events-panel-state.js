// events-panel-state.js: イベントの管理パネル（EventsPanel.vue）の状態です。
// EventAdminApp が syncEventsPanel で合わせ、Vue が描きます。読み込み中・知らせは app が直接書きます。
import { reactive, inject } from "vue";

export const EVENTS_PANEL_KEY = Symbol("events-panel-actions");

/** 知らせの種類：エラー（赤）・成功（緑）・注意（黄） */
export const ALERT_TONES = ["error", "success", "warning"];

export const eventsPanelState = reactive({
  /** 一覧を一度描いたか（読み込む前に「まだ登録されていません」を出さないため） */
  ready: false,
  items: [],
  selectedId: "",
  checkedIds: [],
  selectedLabel: "",
  canAdd: false,
  canPrint: false,
  canRefresh: false,
  refreshing: false,
  selectionNote: { visible: false, highlight: false },
  loading: { active: false, message: "" },
  alert: { message: "", tone: "error" }
});

/**
 * イベントの一覧と、ボタンの押せる・押せないを決めます（Vue も DOM も使わない）。
 * @param {{ events: Array<{ id: string, name?: string, scheduleCount?: number }>, selectedEventId: string, checkedIds: Iterable<string>, signedIn: boolean }} input
 */
export function computeEventsPanel({ events, selectedEventId, checkedIds, signedIn }) {
  const list = Array.isArray(events) ? events : [];
  const selected = list.find((event) => event.id === selectedEventId) || null;
  return {
    items: list.map((event) => ({
      id: event.id,
      name: event.name || event.id,
      meta: `日程 ${Number(event.scheduleCount) || 0} 件`
    })),
    selectedId: selected ? selected.id : "",
    selectedLabel: selected ? selected.name || selected.id : "",
    checkedIds: Array.from(checkedIds || []).filter((id) => list.some((event) => event.id === id)),
    canAdd: Boolean(signedIn),
    canPrint: Boolean(signedIn) && list.length > 0,
    canRefresh: Boolean(signedIn),
    selectionNoteVisible: !selected && list.length > 0
  };
}

/**
 * @returns {{
 *   addEvent: () => void, printEvents: () => void, refreshEvents: () => void,
 *   selectEvent: (id: string) => void, confirmEvent: (id: string) => void,
 *   setChecked: (id: string, checked: boolean) => void,
 *   editSelected: () => void, deleteSelected: () => void, deleteChecked: () => void
 * }}
 */
export function useEventsPanelActions() {
  return inject(EVENTS_PANEL_KEY);
}
