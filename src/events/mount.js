// mount.js: events 画面の Vue の部品（外枠・パネル・ダイアログ・チャット・知らせ）を、EventAdminApp に結び付けてマウントします。
// どの部品をどこに置き、どの操作を渡すかをここにまとめる。マウントの手順は src/mount.js。
import FlowStepper from "../components/events/FlowStepper.vue";
import SidebarSelection from "../components/events/SidebarSelection.vue";
import SidebarTools from "../components/events/SidebarTools.vue";
import HeaderActions from "../components/events/HeaderActions.vue";
import KeyboardHelpDialog from "../components/events/KeyboardHelpDialog.vue";
import InternalStaffRegistrationForm from "../components/events/InternalStaffRegistrationForm.vue";
import { mountAt, mountAll, mountConfirmDialog } from "../mount.js";
import { EVENTS_SHELL_KEY } from "./shell-actions.js";
import { provideActions } from "./app-actions.js";
import { toggleFullscreen } from "./fullscreen.js";
import { printEvents, printGlShift, printGlStaff } from "./print.js";
import { copySelectedScheduleQuestionLink } from "./question-link-actions.js";
import { EVENTS_PANEL_KEY } from "./events-panel-state.js";
import { SCHEDULES_PANEL_KEY } from "./schedules-panel-state.js";
import { GL_APPLICATIONS_KEY } from "./gl-applications-state.js";
import { SCHEDULE_DIALOG_KEY } from "./schedule-dialog-state.js";
import { INTERNAL_STAFF_REGISTRATION_KEY } from "./internal-staff-registration-state.js";

/**
 * @param {import('../../scripts/events/app.js').EventAdminApp} app
 * @param {Document} doc
 */
export function mountEventsUi(app, doc = document) {
  const actions = {
    showPanel: (panelId) => app.navigationManager.showPanel(panelId),
    copyDisplayUrl: () => {
      app.handleDisplayUrlCopy().catch(() => app.announceDisplayUrlCopy(false));
    },
    gotoTelopSchedule: () => app.navigateToTelopSchedule(),
    backup: () => void app.handleBackupClick(),
    restore: () => void app.handleRestoreClick(),
    toggleFullscreen: () => {
      toggleFullscreen().catch(() => {});
    },
    openKeyboardHelp: () => app.openKeyboardHelp(),
    registerKeyboardHelp: (element) => app.registerKeyboardHelp(element)
  };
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
  const internalStaffRegistrationActions = {
    submit: () => void app.submitInternalStaffRegistration()
  };
  const mounts = [
    ["events-stepper-root", FlowStepper],
    ["events-sidebar-selection-root", SidebarSelection],
    ["events-sidebar-tools-root", SidebarTools],
    ["events-header-actions-root", HeaderActions],
    ["keyboard-help-dialog-root", KeyboardHelpDialog],
    ["flow-internal-staff-registration-root", InternalStaffRegistrationForm]
  ];
  const vueApps = mountAll(doc, mounts, [
    [EVENTS_SHELL_KEY, actions],
    [INTERNAL_STAFF_REGISTRATION_KEY, internalStaffRegistrationActions]
  ]);
  vueApps.push(
    mountConfirmDialog(doc, {
      idPrefix: "flow",
      state: app.confirmDialogState,
      accept: () => app.resolveConfirm(true),
      cancel: () => app.resolveConfirm(false)
    })
  );
  return vueApps.filter(Boolean);
}

