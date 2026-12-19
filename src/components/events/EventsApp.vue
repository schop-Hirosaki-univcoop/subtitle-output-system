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
import { provide } from "vue";
import { actionsFor } from "../../events/app-actions.js";
import { useHostPresence } from "../../composables/useHostPresence.js";
import { EVENTS_PANEL_KEY } from "../../events/events-panel-state.js";
import { SCHEDULES_PANEL_KEY } from "../../events/schedules-panel-state.js";
import { SCHEDULE_DIALOG_KEY } from "../../events/schedule-dialog-state.js";

// 選んでいるイベントの在席を購読し、自分の在席を書く（書くのは events の画面だけ。#863）
useHostPresence();

// 中に直接置いた部品に渡す操作（中身は src/events/mount.js が入れる）
for (const key of [EVENTS_PANEL_KEY, SCHEDULES_PANEL_KEY, SCHEDULE_DIALOG_KEY]) {
  provide(key, actionsFor(key));
}
</script>
