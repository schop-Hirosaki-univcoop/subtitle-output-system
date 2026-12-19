<!-- EventsApp.vue: events の画面（operator.html）の全体。テロップ操作も、この中のパネルに入る。
  移している途中なので、今は骨組みだけを描き、パネルなどの中身は別の Vue のアプリがマウントする（src/main-operator.js）。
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
</script>
