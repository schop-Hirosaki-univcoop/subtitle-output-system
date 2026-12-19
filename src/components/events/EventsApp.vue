<!-- EventsApp.vue: events の画面（operator.html）の全体。テロップ操作も、この中のパネルに入る。
  移している途中なので、まだ一部の中身は別の Vue のアプリがマウントする（src/events/mount.js）。中に直接置いた部品の操作は、ここで provide する。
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
import { actionsFor, provideActions } from "../../events/app-actions.js";
import { useHostPresence } from "../../composables/useHostPresence.js";
import { EVENTS_SHELL_KEY } from "../../events/shell-actions.js";
import { EVENTS_PANEL_KEY } from "../../events/events-panel-state.js";
import { INTERNAL_STAFF_REGISTRATION_KEY } from "../../events/internal-staff-registration-state.js";
import { submitInternalStaffRegistration, initInternalStaffRegistration } from "../../events/internal-staff-registration.js";
import { SCHEDULES_PANEL_KEY } from "../../events/schedules-panel-state.js";
import { SCHEDULE_DIALOG_KEY } from "../../events/schedule-dialog-state.js";
import { GL_CONFIG_KEY } from "../../events/gl-config-state.js";
import { GL_APPLICATIONS_KEY } from "../../events/gl-applications-state.js";
import { GL_INTERNAL_STAFF_KEY } from "../../events/gl-internal-staff-state.js";
import { glConfigActions, glApplicationsActions, glInternalStaffActions } from "../../events/gl-panel.js";
import { FACULTIES_KEY } from "../../events/faculties-state.js";
import { facultiesActions, initFacultiesPanel } from "../../events/faculties-panel.js";
import { CHAT_KEY } from "../../events/chat-state.js";
import { chatActions, initChat } from "../../events/chat.js";
import { initFullscreen } from "../../events/fullscreen.js";
import { initPrint } from "../../events/print.js";
import { initLayout } from "../../events/layout.js";
import { initOperatorEmbed } from "../../events/operator-embed.js";

// 選んでいるイベントの在席を購読し、自分の在席を書く（書くのは events の画面だけ。#863）
useHostPresence();

// 中に直接置いた部品に渡す操作（中身は src/events/mount.js が入れる）
for (const key of [EVENTS_SHELL_KEY, EVENTS_PANEL_KEY, SCHEDULES_PANEL_KEY, SCHEDULE_DIALOG_KEY, GL_APPLICATIONS_KEY]) {
  provide(key, actionsFor(key));
}
// GL リストの操作（印刷は今の動きにあるので、応募一覧の印刷だけ src/events/mount.js が足す）
provideActions(GL_APPLICATIONS_KEY, glApplicationsActions);
provide(GL_CONFIG_KEY, glConfigActions);
provide(GL_INTERNAL_STAFF_KEY, glInternalStaffActions);
provide(FACULTIES_KEY, facultiesActions);
provide(CHAT_KEY, chatActions);
provide(INTERNAL_STAFF_REGISTRATION_KEY, { submit: () => void submitInternalStaffRegistration() });

// 学部・学科設定（ログインしたら共通の一覧を購読する）
onBeforeUnmount(initFacultiesPanel());
// オペレーターチャット（管理者の確認が済んだら購読する）
onBeforeUnmount(initChat());
// 内部スタッフの登録のダイアログの学部の一覧
onBeforeUnmount(initInternalStaffRegistration());
// 埋め込みのテロップ操作に、選んでいるものを渡す
onBeforeUnmount(initOperatorEmbed());
// フルスクリーンのボタンの状態（ブラウザの知らせを見張る）
onBeforeUnmount(initFullscreen());
// 印刷のプレビュー（描いたあとで、プレビューの要素を使う）。
// レイアウト（モバイルのパネル・チャットの高さ）も、描いたあとで要素の大きさを見張る
let stopAfterMount = [];
onMounted(() => {
  stopAfterMount = [initPrint(), initLayout()];
});
onBeforeUnmount(() => stopAfterMount.forEach((stop) => stop()));
</script>
