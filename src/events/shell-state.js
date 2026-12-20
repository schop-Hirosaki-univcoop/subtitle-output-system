// shell-state.js: events 画面の外枠（ステップ表示・サイドバー）に出す状態です。
// 外枠は Vue（src/components/events/）が描く。表示は、選んでいるもの（selection-state.js）とログイン（auth-state.js）から computed で求める。
// 状態の決め方は computeShellState（Vue も DOM も使わない純粋な関数）にまとめ、テストします。
import { reactive, computed } from "vue";
import { formatScheduleRange } from "../lib/schedule-range.js";
import { selectionState, selectedEvent, selectedSchedule, canActivatePanelNow } from "./selection-state.js";
import { authState } from "./auth-state.js";
import { shortcutKeyForPanel } from "./panel-config.js";
import { ensureString } from "../lib/text.js";


/**
 * 日程を確定しているか。確定した日程があり、いま選んでいる日程がそれと同じとき。
 * 別の旗として持つと、確定した日程や選んでいる日程と食い違うことがあるので、いつもこの2つから求める。
 */
export function isScheduleSelectionCommitted(committedScheduleId, selectedScheduleId) {
  const committed = ensureString(committedScheduleId);
  return Boolean(committed) && committed === ensureString(selectedScheduleId);
}

/** イベントを選んでから使うツール（番号キーは config.js の SHORTCUT_KEY_TO_PANEL） */
export const EVENT_TOOLS = Object.freeze(
  [
    { id: "operator", label: "テロップ操作" },
    { id: "gl", label: "GLリスト" }
  ].map((tool) => ({ ...tool, shortcut: shortcutKeyForPanel(tool.id) }))
);

/** イベントを選ばなくても使えるツール（全体で共通のデータ） */
export const SHARED_TOOLS = Object.freeze(
  [
    { id: "gl-faculties", label: "学部・学科設定" },
    { id: "dictionary", label: "ルビ辞書" },
    { id: "pickup", label: "Pick Up Question" },
    { id: "logs", label: "操作ログ" }
  ].map((tool) => ({ ...tool, shortcut: shortcutKeyForPanel(tool.id) }))
);

/** ステップ表示（進み具合）。押すとそのパネルへ移る */
export const STEPS = Object.freeze([
  { id: "events", label: "イベント", panel: "events" },
  { id: "schedules", label: "日程", panel: "schedules" },
  { id: "operator", label: "テロップ操作", panel: "operator" }
]);

/**
 * 外枠の状態を計算します。
 * @param {{
 *   activePanel: string,
 *   signedIn: boolean,
 *   event: { id: string, name?: string, scheduleCount?: number, schedules?: unknown[] } | null,
 *   schedule: { id: string, label?: string, rangeText?: string, location?: string } | null,
 *   eventCommitted: boolean,
 *   scheduleCommitted: boolean,
 *   canActivate: (panelId: string) => boolean
 * }} input
 */
export function computeShellState({ activePanel, signedIn, event, schedule, eventCommitted, scheduleCommitted, canActivate }) {
  const hasEvent = Boolean(event);
  const hasSchedule = Boolean(event && schedule);
  const tool = (definition, enabled) => ({
    ...definition,
    enabled: Boolean(enabled) && definition.id !== activePanel,
    active: definition.id === activePanel
  });
  const stepEnabled = {
    events: signedIn,
    schedules: signedIn && canActivate("schedules"),
    operator: signedIn && canActivate("operator")
  };
  const stepComplete = { events: hasEvent, schedules: hasSchedule, operator: false };
  return {
    signedIn,
    activePanel,
    event: hasEvent
      ? {
          name: String(event.name || event.id || ""),
          scheduleCount:
            typeof event.scheduleCount === "number" ? event.scheduleCount : Array.isArray(event.schedules) ? event.schedules.length : 0
        }
      : null,
    schedule: hasSchedule
      ? {
          label: String(schedule.label || schedule.id || ""),
          rangeText: String(schedule.rangeText || ""),
          location: String(schedule.location || "").trim()
        }
      : null,
    steps: STEPS.map((step) => ({
      ...step,
      // ツールを開いているときは、どのステップも「今いる所」にしない（ステップはイベント→日程→テロップの進み具合だけ）
      active: step.panel === activePanel,
      complete: stepComplete[step.id] && step.panel !== activePanel,
      enabled: stepEnabled[step.id] && step.panel !== activePanel
    })),
    eventTools: EVENT_TOOLS.map((definition) =>
      tool(definition, signedIn && (eventCommitted || scheduleCommitted) && canActivate(definition.id))
    ),
    sharedTools: SHARED_TOOLS.map((definition) => tool(definition, signedIn && canActivate(definition.id)))
  };
}

/** 外枠の表示。選んでいるものとログインの状態から求める */
const shellView = computed(() => {
  const schedule = selectedSchedule.value;
  return computeShellState({
    activePanel: String(selectionState.activePanel || "events"),
    signedIn: Boolean(authState.user),
    event: selectedEvent.value,
    schedule: schedule ? { ...schedule, rangeText: formatScheduleRange(schedule.startAt, schedule.endAt) } : null,
    eventCommitted: selectionState.eventCommitted,
    scheduleCommitted: isScheduleSelectionCommitted(selectionState.committedScheduleId, selectionState.selectedScheduleId),
    canActivate: canActivatePanelNow
  });
});

/** 外枠の状態（Vue の部品がこれを読む）。表示は shellView から読み、ここで書くのはコピーの結果とヘッダーの操作だけ */
export const shellState = reactive({
  get signedIn() {
    return shellView.value.signedIn;
  },
  get activePanel() {
    return shellView.value.activePanel;
  },
  get event() {
    return shellView.value.event;
  },
  get schedule() {
    return shellView.value.schedule;
  },
  get steps() {
    return shellView.value.steps;
  },
  get eventTools() {
    return shellView.value.eventTools;
  },
  get sharedTools() {
    return shellView.value.sharedTools;
  },
  /** 表示URLのコピーの結果（"idle" | "success" | "error"）。イベントを選んでいないときは出さない */
  get copyStatus() {
    return selectionState.selectedEventId ? this.copyResult : "idle";
  },
  get copyMessage() {
    return selectionState.selectedEventId ? this.copyResultMessage : "";
  },
  copyResult: "idle",
  copyResultMessage: "",
  /** どのディスプレイの URL をコピーしたか（DISPLAY_PAGES の id。結果は、そのボタンにだけ出す） */
  copyTarget: "",
  /** ヘッダーの操作（HeaderActions.vue） */
  header: {
    backupBusy: false,
    restoreBusy: false,
    fullscreenSupported: false,
    fullscreenActive: false
  }
});
