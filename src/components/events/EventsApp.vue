<!-- EventsApp.vue: events の画面（operator.html）の全体。テロップ操作も、この中のパネルに入る。
  部品に渡す操作をここで provide し、画面の流れ（ログイン・読み込み・選ぶ・確定して進む）と見張りを始める。
  テロップ操作（src/operator）の部品もこの中にあり、操作は src/operator/telop.js の telopProvides で渡す。
  docs/standards/vue-architecture.md -->
<template>
  <AppHeader />
  <EventsWorkspace />
  <AppDialogs />
  <AppFooter />
</template>

<script setup>
import AppHeader from "./layout/AppHeader.vue";
import EventsWorkspace from "./layout/EventsWorkspace.vue";
import AppDialogs from "./layout/AppDialogs.vue";
import AppFooter from "./layout/AppFooter.vue";
import { onBeforeUnmount, onMounted, provide } from "vue";
import { useHostPresence } from "../../composables/useHostPresence.js";
import { EVENTS_SHELL_KEY } from "../../events/shell-actions.js";
import { EVENTS_PANEL_KEY } from "../../events/events-panel-state.js";
import { SCHEDULES_PANEL_KEY } from "../../events/schedules-panel-state.js";
import { SCHEDULE_DIALOG_KEY } from "../../events/schedule-dialog-state.js";
import { GL_CONFIG_KEY } from "../../events/gl-config-state.js";
import { GL_APPLICATIONS_KEY } from "../../events/gl-applications-state.js";
import { GL_INTERNAL_STAFF_KEY } from "../../events/gl-internal-staff-state.js";
import { FACULTIES_KEY } from "../../events/faculties-state.js";
import { CHAT_KEY } from "../../events/chat-state.js";
import { INTERNAL_STAFF_REGISTRATION_KEY } from "../../events/internal-staff-registration-state.js";
import * as flow from "../../events/flow.js";
import { initKeyboard } from "../../events/keyboard.js";
import { initScheduleConflict } from "../../events/schedule-conflict.js";
import { gasApi } from "../../services/gas-api.js";
import { confirmDialog } from "../../events/confirm.js";
import { openDialog } from "../../events/dialog-state.js";
import { glConfigActions, glApplicationsActions, glInternalStaffActions, initGlPanel } from "../../events/gl-panel.js";
import { facultiesActions, initFacultiesPanel } from "../../events/faculties-panel.js";
import { chatActions, initChat } from "../../events/chat.js";
import { submitInternalStaffRegistration, initInternalStaffRegistration } from "../../events/internal-staff-registration.js";
import { backupDatabase, restoreDatabase, copyDisplayUrl, openKeyboardHelp } from "../../events/header-actions.js";
import { copySelectedScheduleQuestionLink } from "../../events/question-link-actions.js";
import { toggleFullscreen, initFullscreen } from "../../events/fullscreen.js";
import { printEvents, printGlShift, printGlStaff, initPrint } from "../../events/print.js";
import { initLayout } from "../../events/layout.js";
import { initTelopLink } from "../../events/telop-link.js";
import { initTelop, telopProvides } from "../../operator/telop.js";

// --- 部品に渡す操作 ---
provide(EVENTS_SHELL_KEY, {
  showPanel: flow.showPanel,
  copyDisplayUrl: (targetId) => void copyDisplayUrl(targetId),
  gotoTelopSchedule: flow.navigateToTelopSchedule,
  backup: () => void backupDatabase(),
  restore: () => void restoreDatabase(flow.loadEvents),
  toggleFullscreen: () => void toggleFullscreen().catch(() => {}),
  openKeyboardHelp
});
provide(EVENTS_PANEL_KEY, {
  addEvent: () => flow.openEventDialog({ mode: "create" }),
  printEvents,
  refreshEvents: () => void flow.refreshEvents(),
  selectEvent: flow.selectOnlyEvent,
  confirmEvent: flow.confirmEventFromList,
  toggleSelected: flow.toggleEventSelected,
  editSelected: flow.editSelectedEvent,
  deleteSelected: flow.deleteSelectedEvent,
  deleteSelection: () => void flow.deleteSelectedEvents(),
  submitEventDialog: () => void flow.submitEventDialog(),
  closeEventDialog: flow.closeEventDialog
});
provide(SCHEDULES_PANEL_KEY, {
  addSchedule: () => flow.openScheduleDialog({ mode: "create" }),
  refreshSchedules: () => void flow.refreshSchedules(),
  selectSchedule: flow.selectOnlySchedule,
  confirmSchedule: flow.confirmScheduleFromList,
  toggleSelected: flow.toggleScheduleSelected,
  editSelected: flow.editSelectedSchedule,
  deleteSelected: flow.deleteSelectedSchedule,
  deleteSelection: () => void flow.deleteSelectedSchedules(),
  copyQuestionLink: () => void copySelectedScheduleQuestionLink()
});
provide(SCHEDULE_DIALOG_KEY, { submit: () => void flow.submitScheduleDialog(), close: flow.closeScheduleDialog });
provide(GL_APPLICATIONS_KEY, { ...glApplicationsActions, print: printGlShift, printStaff: printGlStaff });
provide(GL_CONFIG_KEY, glConfigActions);
provide(GL_INTERNAL_STAFF_KEY, glInternalStaffActions);
provide(FACULTIES_KEY, facultiesActions);
provide(CHAT_KEY, chatActions);
provide(INTERNAL_STAFF_REGISTRATION_KEY, { submit: () => void submitInternalStaffRegistration() });
// テロップ操作の部品（質問の一覧・帯・操作のバー・右サイドテロップ・ルビ辞書・Pick Up・操作ログ・バナー）
telopProvides.forEach(([key, actions]) => provide(key, actions));

// --- 見張り（止める関数は、外すときに呼ぶ） ---
const stops = [];
const keep = (stop) => stops.push(stop);

// 選んでいるイベントの在席を購読し、自分の在席を書く（書くのは events の画面だけ。#863）
useHostPresence();
// 日程の競合（ディスプレイの割り当ての購読と判定）
keep(
  initScheduleConflict({
    api: gasApi,
    openDialog,
    showPanel: flow.showPanel,
    setCommittedSchedule: (scheduleId) => flow.setCommittedSchedule(scheduleId),
    followSchedule: flow.followDisplaySchedule
  })
);
// GL リスト（開いているときだけ読み込む）・学部・学科設定・チャット・内部スタッフの登録の学部の一覧
keep(initGlPanel({ confirm: confirmDialog }));
keep(initFacultiesPanel());
keep(initChat());
keep(initInternalStaffRegistration());
// テロップ操作に、選んでいるもの・開いているパネルを渡す
keep(initTelopLink());
// フルスクリーンのボタンの状態・キー操作
keep(initFullscreen());
keep(initKeyboard());
// ログイン・読み込み（ログイン画面からの引き継ぎ）
keep(flow.initEventsFlow());
// 印刷のプレビューとレイアウトは、描いたあとで要素を使う
onMounted(() => {
  keep(initPrint());
  keep(initLayout());
  // テロップ操作（質問の一覧は、描いた枠を使う）
  keep(initTelop());
});
onBeforeUnmount(() => stops.forEach((stop) => stop()));
</script>
