<!-- PickupFilters.vue: Pick Up Question のパネルの上（読み込み中の表示・知らせ・ジャンルの絞り込みのタブ）。
  タブは ←→↑↓・Home・End で移ると、そのジャンルに絞り込む（選んでいるタブだけ Tab で止まる） -->
<template>
  <ToolLoader
    :visible="state.loader.visible"
    :steps="PICKUP_LOADER_STEPS"
    :step="state.loader.step"
    steps-label="Pick Up 初期化ステップ"
  />
  <div class="hub-alert" role="alert" :hidden="!state.alert">{{ state.alert }}</div>
  <div ref="tablist" class="pickup-tabs" role="tablist" aria-label="ジャンルで絞り込む" @keydown="onKeydown">
    <button
      v-for="tab in PICKUP_FILTER_TABS"
      :key="tab.value"
      type="button"
      class="pickup-tab"
      :class="{ 'is-active': tab.value === state.filter }"
      role="tab"
      :data-genre="tab.value"
      :aria-selected="tab.value === state.filter ? 'true' : 'false'"
      :tabindex="tab.value === state.filter ? 0 : -1"
      @click="actions.setFilter(tab.value)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import ToolLoader from './ToolLoader.vue';
import { pickupState as state, usePickupActions, PICKUP_LOADER_STEPS, PICKUP_FILTER_TABS } from '../../operator/pickup-state.js';

const actions = usePickupActions();
const tablist = ref(null);

const MOVES = {
  ArrowRight: (i, n) => (i + 1) % n,
  ArrowDown: (i, n) => (i + 1) % n,
  ArrowLeft: (i, n) => (i - 1 + n) % n,
  ArrowUp: (i, n) => (i - 1 + n) % n,
  Home: () => 0,
  End: (i, n) => n - 1
};

function onKeydown(event) {
  const index = PICKUP_FILTER_TABS.findIndex((tab) => tab.value === event.target?.dataset?.genre);
  if (index < 0) return;
  const move = MOVES[event.key];
  if (!move) return;
  event.preventDefault();
  const next = PICKUP_FILTER_TABS[move(index, PICKUP_FILTER_TABS.length)];
  actions.setFilter(next.value);
  tablist.value?.querySelector(`[data-genre="${CSS.escape(next.value)}"]`)?.focus();
}
</script>
