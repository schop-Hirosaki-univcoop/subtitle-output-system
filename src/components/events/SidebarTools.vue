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

<style scoped>
.sidebar-nav{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem solid rgba(70,108,156,.4);
  background:linear-gradient(180deg, rgba(14,26,44,.82), rgba(8,16,30,.78));
  box-shadow:0 1rem 4rem rgba(4,12,28,.4), inset 0 0.0625rem 0 rgba(255,255,255,.04);
  backdrop-filter:blur(1rem);
}
.sidebar-nav__group{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.sidebar-nav__heading{
  margin:0;
  font-size:var(--font-size-caption);
  font-weight:600;
  color:var(--color-text-muted);
}
.sidebar-nav__button{
  font-size:var(--font-size-body);
  display:flex;
  align-items:center;
  justify-content:space-between;
  width:100%;
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid rgba(70,108,156,.32);
  background:linear-gradient(180deg, rgba(18,30,50,.82), rgba(10,18,34,.82));
  color:#eaf2ff;
  font-weight:600;
  letter-spacing:0.0078125em;
  transition:background .25s ease, border-color .25s ease, box-shadow .25s ease, transform .2s ease;
  text-align:left;
}
.sidebar-nav__button:hover:not(:disabled){
  border-color:rgba(128,184,248,.55);
  box-shadow:0 1rem 2rem rgba(0,0,0,.36);
  background:linear-gradient(180deg, rgba(30,48,78,.88), rgba(12,24,46,.84));
  transform:translateY(-0.125rem);
}
.sidebar-nav__button:disabled{
  opacity:.58;
  cursor:not-allowed;
  color:rgba(233,242,255,.55);
}
</style>
