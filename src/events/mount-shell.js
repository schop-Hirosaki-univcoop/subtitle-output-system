// mount-shell.js: events 画面の外枠（ステップ表示・サイドバー）の Vue の部品を、EventAdminApp に結び付けてマウントします。
import { createApp } from "vue";
import FlowStepper from "../components/events/FlowStepper.vue";
import SidebarSelection from "../components/events/SidebarSelection.vue";
import SidebarTools from "../components/events/SidebarTools.vue";
import HeaderActions from "../components/events/HeaderActions.vue";
import EventsPanel from "../components/events/EventsPanel.vue";
import SchedulesPanel from "../components/events/SchedulesPanel.vue";
import GlPanel from "../components/events/GlPanel.vue";
import GlInternalStaffDialog from "../components/events/GlInternalStaffDialog.vue";
import KeyboardHelpDialog from "../components/events/KeyboardHelpDialog.vue";
import ChatPanel from "../components/events/ChatPanel.vue";
import FacultiesPanel from "../components/events/FacultiesPanel.vue";
import ScheduleConflictForm from "../components/events/ScheduleConflictForm.vue";
import ScheduleDialogForm from "../components/events/ScheduleDialogForm.vue";
import InternalStaffRegistrationForm from "../components/events/InternalStaffRegistrationForm.vue";
import { mountConfirmDialog } from "../mount-confirm-dialog.js";
import { EVENTS_SHELL_KEY } from "./shell-actions.js";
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
export function mountEventsShell(app, doc = document) {
  const actions = {
    showPanel: (panelId) => app.showPanel(panelId),
    copyDisplayUrl: () => {
      app.handleDisplayUrlCopy().catch(() => app.announceDisplayUrlCopy(false));
    },
    gotoTelopSchedule: () => app.navigateToTelopSchedule(),
    backup: () => void app.handleBackupClick(),
    restore: () => void app.handleRestoreClick(),
    toggleFullscreen: () => {
      app.toggleFullscreen().catch(() => app.updateFullscreenButton());
    },
    openKeyboardHelp: () => app.openKeyboardHelp(),
    registerKeyboardHelp: (element) => app.registerKeyboardHelp(element)
  };
  const panelActions = {
    addEvent: () => app.openEventDialog({ mode: "create" }),
    printEvents: () => app.handleEventPrint(),
    refreshEvents: () => void app.refreshEvents(),
    selectEvent: (id) => app.selectOnlyEvent(id),
    confirmEvent: (id) => app.confirmEventFromList(id),
    toggleSelected: (id, selected) => app.toggleEventSelected(id, selected),
    editSelected: () => app.editSelectedEvent(),
    deleteSelected: () => app.deleteSelectedEvent(),
    deleteSelection: () => app.handleEventBatchDelete()
  };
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
    print: () => app.handleGlPrint(),
    printStaff: () => app.handleGlStaffPrint(),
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
    ["events-panel-root", EventsPanel],
    ["schedules-panel-root", SchedulesPanel],
    ["gl-panel-root", GlPanel],
    ["gl-internal-staff-dialog-root", GlInternalStaffDialog],
    ["keyboard-help-dialog-root", KeyboardHelpDialog],
    ["gl-faculties-root", FacultiesPanel],
    ["flow-schedule-conflict-root", ScheduleConflictForm],
    ["flow-schedule-dialog-root", ScheduleDialogForm],
    ["flow-internal-staff-registration-root", InternalStaffRegistrationForm]
  ];
  const vueApps = mounts
    .map(([id, component]) => {
      const container = doc.getElementById(id);
      if (!container) {
        console.warn(`[Vue] events の外枠のマウント先（#${id}）が見つかりません`);
        return null;
      }
      const vueApp = createApp(component);
      vueApp.provide(EVENTS_SHELL_KEY, actions);
      vueApp.provide(EVENTS_PANEL_KEY, panelActions);
      vueApp.provide(SCHEDULES_PANEL_KEY, schedulesActions);
      vueApp.provide(GL_APPLICATIONS_KEY, glApplicationsActions);
      vueApp.provide(GL_INTERNAL_STAFF_KEY, glInternalStaffActions);
      vueApp.provide(GL_CONFIG_KEY, glConfigActions);
      vueApp.provide(FACULTIES_KEY, app.tools.glFaculties.actions);
      vueApp.provide(SCHEDULE_CONFLICT_KEY, scheduleConflictActions);
      vueApp.provide(SCHEDULE_DIALOG_KEY, scheduleDialogActions);
      vueApp.provide(INTERNAL_STAFF_REGISTRATION_KEY, internalStaffRegistrationActions);
      vueApp.mount(container);
      return vueApp;
    })
    .filter(Boolean);
  vueApps.push(...mountChat(app, doc));
  const confirmApp = mountConfirmDialog(
    {
      idPrefix: "flow",
      state: app.confirmDialogState,
      accept: () => app.resolveConfirm(true),
      cancel: () => app.resolveConfirm(false)
    },
    doc
  );
  if (confirmApp) vueApps.push(confirmApp);
  return vueApps;
}

/**
 * オペレーターチャットの中身を、<section id="flow-chat-panel"> の中にマウントします（枠は events 画面が高さの見張りに使うので残す）。
 * キー操作（/・M・↑↓）が使う入力欄とスクロールの要素を、マウントのあとで app.dom に入れ直す。
 */
function mountChat(app, doc) {
  const container = doc.getElementById("flow-chat-panel");
  if (!container) {
    console.warn("[Vue] オペレーターチャットのマウント先（#flow-chat-panel）が見つかりません");
    return [];
  }
  const vueApp = createApp(ChatPanel);
  vueApp.provide(CHAT_KEY, app.chat.actions);
  vueApp.mount(container);
  if (app.dom) {
    app.dom.chatScroll = doc.getElementById("flow-chat-scroll");
    app.dom.chatInput = doc.getElementById("flow-chat-input");
  }
  return [vueApp];
}
