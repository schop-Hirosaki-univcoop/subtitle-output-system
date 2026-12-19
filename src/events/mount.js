// mount.js: events 画面の Vue の部品（外枠・パネル・ダイアログ・チャット・知らせ）を、EventAdminApp に結び付けてマウントします。
// どの部品をどこに置き、どの操作を渡すかをここにまとめる。マウントの手順は src/mount.js。
import FlowStepper from "../components/events/FlowStepper.vue";
import SidebarSelection from "../components/events/SidebarSelection.vue";
import SidebarTools from "../components/events/SidebarTools.vue";
import HeaderActions from "../components/events/HeaderActions.vue";
import SchedulesPanel from "../components/events/SchedulesPanel.vue";
import GlPanel from "../components/events/GlPanel.vue";
import GlInternalStaffDialog from "../components/events/GlInternalStaffDialog.vue";
import KeyboardHelpDialog from "../components/events/KeyboardHelpDialog.vue";
import ChatPanel from "../components/events/ChatPanel.vue";
import FacultiesPanel from "../components/events/FacultiesPanel.vue";
import ScheduleConflictForm from "../components/events/ScheduleConflictForm.vue";
import ScheduleDialogForm from "../components/events/ScheduleDialogForm.vue";
import InternalStaffRegistrationForm from "../components/events/InternalStaffRegistrationForm.vue";
import ScheduleConsensusToast from "../components/events/ScheduleConsensusToast.vue";
import { mountAt, mountAll, mountConfirmDialog } from "../mount.js";
import { EVENTS_SHELL_KEY } from "./shell-actions.js";
import { provideActions } from "./app-actions.js";
import { EVENTS_PANEL_KEY } from "./events-panel-state.js";
import { SCHEDULES_PANEL_KEY } from "./schedules-panel-state.js";
import { GL_APPLICATIONS_KEY } from "./gl-applications-state.js";
import { GL_INTERNAL_STAFF_KEY } from "./gl-internal-staff-state.js";
import { GL_CONFIG_KEY } from "./gl-config-state.js";
import { CHAT_KEY } from "./chat-state.js";
import { FACULTIES_KEY } from "./faculties-state.js";
import { SCHEDULE_CONFLICT_KEY } from "./schedule-conflict-state.js";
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
      app.fullscreen.toggle().catch(() => {});
    },
    openKeyboardHelp: () => app.openKeyboardHelp(),
    registerKeyboardHelp: (element) => app.registerKeyboardHelp(element)
  };
  const panelActions = {
    addEvent: () => app.openEventDialog({ mode: "create" }),
    printEvents: () => app.print.printEvents(),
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
    copyQuestionLink: () => void app.questionLinkManager.copySelectedScheduleLink()
  };
  const gl = () => app.tools.gl;
  const glApplicationsActions = {
    setView: (view) => gl().setActiveApplicationView(view),
    setSourceFilter: (value) => gl().setApplicationFilter("sourceFilter", value),
    setRoleFilter: (value) => gl().setApplicationFilter("roleFilter", value),
    setBucketFilter: (value) => gl().setApplicationFilter("bucketFilter", value),
    assign: (glId, scheduleId, value) => gl().handleAssignmentChange(glId, scheduleId, value),
    print: () => app.print.printGlShift(),
    printStaff: () => app.print.printGlStaff(),
    addInternal: () => gl().openInternalStaffDialog(),
    editInternal: (id) => gl().openInternalStaffDialog(id)
  };
  const glInternalStaffActions = {
    registerDialog: (element) => gl().registerInternalStaffDialog(element),
    submit: () => void gl().submitInternalStaff(),
    remove: () => void gl().deleteInternalStaff(),
    changeFaculty: () => gl().changeInternalFaculty(),
    selectAcademic: (depth, value) => gl().selectInternalAcademic(depth, value)
  };
  const glConfigActions = {
    setTab: (tab) => gl().setActiveTab(tab),
    changeTeamCount: () => gl().handleDefaultTeamCountChange(),
    changeScheduleTeam: (scheduleId) => gl().handleScheduleTeamChange(scheduleId),
    save: () => void gl().saveConfig(),
    copyUrl: () => void gl().copyFormUrl()
  };
  const scheduleDialogActions = {
    submit: () => app.submitScheduleDialog()
  };
  const internalStaffRegistrationActions = {
    submit: () => void app.submitInternalStaffRegistration()
  };
  const scheduleConflictActions = {
    submit: () => void app.scheduleConflictManager.handleSubmit()
  };
  const mounts = [
    ["events-stepper-root", FlowStepper],
    ["events-sidebar-selection-root", SidebarSelection],
    ["events-sidebar-tools-root", SidebarTools],
    ["events-header-actions-root", HeaderActions],
    ["schedules-panel-root", SchedulesPanel],
    ["gl-panel-root", GlPanel],
    ["gl-internal-staff-dialog-root", GlInternalStaffDialog],
    ["keyboard-help-dialog-root", KeyboardHelpDialog],
    ["gl-faculties-root", FacultiesPanel],
    ["flow-schedule-conflict-root", ScheduleConflictForm],
    ["flow-schedule-dialog-root", ScheduleDialogForm],
    ["flow-internal-staff-registration-root", InternalStaffRegistrationForm]
  ];
  const vueApps = mountAll(doc, mounts, [
    [EVENTS_SHELL_KEY, actions],
    [SCHEDULES_PANEL_KEY, schedulesActions],
    [GL_APPLICATIONS_KEY, glApplicationsActions],
    [GL_INTERNAL_STAFF_KEY, glInternalStaffActions],
    [GL_CONFIG_KEY, glConfigActions],
    [FACULTIES_KEY, app.tools.glFaculties.actions],
    [SCHEDULE_CONFLICT_KEY, scheduleConflictActions],
    [SCHEDULE_DIALOG_KEY, scheduleDialogActions],
    [INTERNAL_STAFF_REGISTRATION_KEY, internalStaffRegistrationActions]
  ]);
  // 「テロップ操作は○○で進行します」の知らせ（枠は ui-renderer.js が hidden で出し入れする）
  vueApps.push(mountAt(doc, "flow-schedule-consensus-toast", ScheduleConsensusToast));
  vueApps.push(mountChat(app, doc));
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

/**
 * オペレーターチャットの中身を、<section id="flow-chat-panel"> の中にマウントします（枠は events 画面が高さの見張りに使うので残す）。
 * キー操作（/・M・↑↓）が使う入力欄とスクロールの要素を、マウントのあとで app.dom に入れ直す。
 */
function mountChat(app, doc) {
  const vueApp = mountAt(doc, "flow-chat-panel", ChatPanel, [[CHAT_KEY, app.chat.actions]]);
  if (vueApp && app.dom) {
    app.dom.chatScroll = doc.getElementById("flow-chat-scroll");
    app.dom.chatInput = doc.getElementById("flow-chat-input");
  }
  return vueApp;
}
