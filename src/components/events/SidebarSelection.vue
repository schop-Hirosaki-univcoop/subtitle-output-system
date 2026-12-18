<!-- SidebarSelection.vue: サイドバーの「選択中のイベント」「選択中の日程」のカード -->
<template>
  <!-- 選択中のイベント：カードを押すとイベントの一覧へ。イベントを選んだら使える操作はカードの中に置く -->
  <div class="sidebar-card sidebar-card--with-actions">
    <button class="sidebar-card__main" type="button" @click="actions.showPanel('events')">
      <span class="sidebar-card__title">選択中のイベント <kbd>1</kbd></span>
      <span class="sidebar-card__name">{{ shellState.event ? shellState.event.name : '—' }}</span>
      <span class="sidebar-card__stats" role="presentation">
        <span class="sidebar-card__stat">
          <span class="sidebar-card__stat-label">日程数</span>
          <span class="sidebar-card__stat-value">{{ shellState.event ? `${shellState.event.scheduleCount}件` : '—' }}</span>
        </span>
      </span>
    </button>
    <div v-if="shellState.event" class="sidebar-card-actions">
      <button
        class="sidebar-card-actions__button"
        :class="{ 'is-success': shellState.copyStatus === 'success', 'is-error': shellState.copyStatus === 'error' }"
        type="button"
        @click="actions.copyDisplayUrl()"
      >
        {{ copyLabel }}
      </button>
      <button class="sidebar-card-actions__button" type="button" @click="actions.gotoTelopSchedule()">
        テロップ操作の日程へ移動
      </button>
    </div>
  </div>
  <span class="visually-hidden" aria-live="polite">{{ shellState.copyMessage }}</span>

  <button
    class="sidebar-card sidebar-card--action"
    type="button"
    :disabled="!shellState.event"
    @click="actions.showPanel('schedules')"
  >
    <span class="sidebar-card__title">選択中の日程 <kbd>2</kbd></span>
    <span v-if="shellState.schedule" class="flow-selection-summary">
      <span class="flow-selection-summary__item">
        <span class="flow-selection-summary__label">日程</span><span>{{ shellState.schedule.label }}</span>
      </span>
      <span v-if="shellState.schedule.rangeText" class="flow-selection-summary__item">
        <span class="flow-selection-summary__label">時間</span><span>{{ shellState.schedule.rangeText }}</span>
      </span>
      <span v-if="shellState.schedule.location" class="flow-selection-summary__item">
        <span class="flow-selection-summary__label">場所</span><span>{{ shellState.schedule.location }}</span>
      </span>
    </span>
    <span v-else class="sidebar-card__placeholder">
      {{ shellState.event ? '日程を選択してください。' : 'イベントを選択してください。' }}
    </span>
  </button>
</template>

<script setup>
import { computed } from 'vue';
import { shellState } from '../../events/shell-state.js';
import { useShellActions } from '../../events/shell-actions.js';

const actions = useShellActions();
const copyLabel = computed(() => {
  if (shellState.copyStatus === 'success') return 'コピーしました';
  if (shellState.copyStatus === 'error') return 'コピーできません';
  return '表示URLをコピー';
});
</script>
