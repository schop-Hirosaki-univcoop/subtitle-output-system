// mount.js: EventsApp.vue の中の部品に渡す操作のうち、まだ今の動き（EventAdminApp）が受け持つものを入れます。
// 部品は全部 EventsApp.vue の中にある。入れ物は app-actions.js。
import { EVENTS_SHELL_KEY } from "./shell-actions.js";
import { provideActions } from "./app-actions.js";
import { toggleFullscreen } from "./fullscreen.js";
import { backupDatabase, restoreDatabase, copyDisplayUrl, openKeyboardHelp } from "./header-actions.js";
import { printEvents, printGlShift, printGlStaff } from "./print.js";
import { copySelectedScheduleQuestionLink } from "./question-link-actions.js";
import { EVENTS_PANEL_KEY } from "./events-panel-state.js";
import { SCHEDULES_PANEL_KEY } from "./schedules-panel-state.js";
import { GL_APPLICATIONS_KEY } from "./gl-applications-state.js";
import { SCHEDULE_DIALOG_KEY } from "./schedule-dialog-state.js";

/**
 * @param {import('../../scripts/events/app.js').EventAdminApp} app
 */
export function mountEventsUi(app) {
  // 外枠（ヘッダー・ステップ表示・サイドバー・キーボード操作の一覧）
  provideActions(EVENTS_SHELL_KEY, {
    showPanel: (panelId) => app.navigationManager.showPanel(panelId),
    copyDisplayUrl: () => void copyDisplayUrl(),
    gotoTelopSchedule: () => app.navigateToTelopSchedule(),
    backup: () => void backupDatabase(),
    restore: () => void restoreDatabase(() => app.loadEvents()),
    toggleFullscreen: () => {
      toggleFullscreen().catch(() => {});
    },
    openKeyboardHelp
  });
  const panelActions = {
    addEvent: () => app.openEventDialog({ mode: "create" }),
    printEvents: () => printEvents(),
    refreshEvents: () => void app.refreshEvents(),
    selectEvent: (id) => app.selectOnlyEvent(id),
    confirmEvent: (id) => app.confirmEventFromList(id),
    toggleSelected: (id, selected) => app.toggleEventSelected(id, selected),
    editSelected: () => app.editSelectedEvent(),
    deleteSelected: () => app.deleteSelectedEvent(),
    deleteSelection: () => app.handleEventBatchDelete(),
    submitEventDialog: () => void app.submitEventDialog(),
    closeEventDialog: () => app.closeDialog(app.dom.eventDialog)
  };
  // イベントのパネルとダイアログは EventsApp.vue の中にある
  provideActions(EVENTS_PANEL_KEY, panelActions);
  const schedulesActions = {
    addSchedule: () => app.openScheduleDialog({ mode: "create" }),
    refreshSchedules: () => void app.refreshSchedules(),
    selectSchedule: (id) => app.selectOnlySchedule(id),
    confirmSchedule: (id) => app.confirmScheduleFromList(id),
    toggleSelected: (id, selected) => app.toggleScheduleSelected(id, selected),
    editSelected: () => app.editSelectedSchedule(),
    deleteSelected: () => app.deleteSelectedSchedule(),
    deleteSelection: () => app.handleScheduleBatchDelete(),
    copyQuestionLink: () => void copySelectedScheduleQuestionLink()
  };
  // 日程のパネルとダイアログは EventsApp.vue の中にある
  provideActions(SCHEDULES_PANEL_KEY, schedulesActions);
  // GL リストの応募一覧の印刷（ほかの GL の操作は src/events/gl-panel.js。EventsApp.vue が渡す）
  provideActions(GL_APPLICATIONS_KEY, {
    print: () => printGlShift(),
    printStaff: () => printGlStaff()
  });
  provideActions(SCHEDULE_DIALOG_KEY, {
    submit: () => app.submitScheduleDialog(),
    close: () => app.closeDialog(app.dom.scheduleDialog)
  });
}

