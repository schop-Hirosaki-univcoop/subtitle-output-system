// shell-state.js: events 画面の外枠（ステップ表示・サイドバー）に出す状態です。
// 外枠は Vue（src/components/events/）が描き、EventAdminApp は状態が変わったときに syncShellState を呼ぶだけにします。
// 状態の決め方は computeShellState（Vue も DOM も使わない純粋な関数）にまとめ、テストします。
import { reactive } from "vue";
import { shortcutKeyForPanel } from "../../scripts/events/config.js";
import { ensureString } from "../../scripts/shared/text.js";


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

/** 外枠の状態（Vue の部品がこれを読む） */
export const shellState = reactive({
  ...computeShellState({
    activePanel: "events",
    signedIn: false,
    event: null,
    schedule: null,
    eventCommitted: false,
    scheduleCommitted: false,
    canActivate: () => false
  }),
  /** 表示URLのコピーの結果（"idle" | "success" | "error"） */
  copyStatus: "idle",
  copyMessage: "",
  /** ヘッダーの操作（HeaderActions.vue） */
  header: {
    backupBusy: false,
    restoreBusy: false,
    /** 「復元」（DB 全体の上書き）を出すか。GAS の SUPER_ADMIN_EMAILS に載っている人だけ */
    canRestore: false,
    fullscreenSupported: false,
    fullscreenActive: false
  }
});

/**
 * EventAdminApp の今の状態から、外枠の状態を計算し直します。
 * @param {import('../../scripts/events/app.js').EventAdminApp} app
 * @param {(startAt: unknown, endAt: unknown) => string} formatRange
 */
export function syncShellState(app, formatRange) {
  const schedule = app.getSelectedSchedule?.() || null;
  Object.assign(
    shellState,
    computeShellState({
      activePanel: String(app.activePanel || "events"),
      signedIn: Boolean(app.currentUser),
      event: app.getSelectedEvent?.() || null,
      schedule: schedule ? { ...schedule, rangeText: formatRange(schedule.startAt, schedule.endAt) } : null,
      eventCommitted: Boolean(app.eventSelectionCommitted),
      scheduleCommitted: Boolean(app.scheduleSelectionCommitted),
      canActivate: (panelId) => app.navigationManager.canActivatePanel(panelId)
    })
  );
}
