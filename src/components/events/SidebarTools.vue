<!-- SidebarTools.vue: サイドバーのツールの一覧。イベントごとのものと、全体で共通のものを分ける -->
<template>
  <nav class="sidebar-nav" aria-label="ツール">
    <section class="sidebar-nav__group" aria-labelledby="sidebar-nav-event-title">
      <h2 id="sidebar-nav-event-title" class="sidebar-nav__heading">このイベント</h2>
      <button
        v-for="tool in shellState.eventTools"
        :key="tool.id"
        class="sidebar-nav__button"
        :class="{ 'is-active': tool.active }"
        :aria-current="tool.active ? 'page' : undefined"
        type="button"
        :data-panel-target="tool.id"
        :disabled="!tool.enabled && !tool.active"
        @click="actions.showPanel(tool.id)"
      >
        {{ tool.label }} <kbd>{{ tool.shortcut }}</kbd>
      </button>
    </section>
    <section class="sidebar-nav__group" aria-labelledby="sidebar-nav-shared-title">
      <h2 id="sidebar-nav-shared-title" class="sidebar-nav__heading">共通</h2>
      <button
        v-for="tool in shellState.sharedTools"
        :key="tool.id"
        class="sidebar-nav__button"
        :class="{ 'is-active': tool.active }"
        :aria-current="tool.active ? 'page' : undefined"
        type="button"
        :data-panel-target="tool.id"
        :disabled="!tool.enabled && !tool.active"
        @click="actions.showPanel(tool.id)"
      >
        {{ tool.label }} <kbd>{{ tool.shortcut }}</kbd>
      </button>
    </section>
  </nav>
</template>

<script setup>
import { shellState } from '../../events/shell-state.js';
import { useShellActions } from '../../events/shell-actions.js';

const actions = useShellActions();
</script>
