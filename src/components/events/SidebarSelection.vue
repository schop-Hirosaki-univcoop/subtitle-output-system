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
      <!-- ディスプレイの URL（display.html と質問拡大版の display2.html）。コピーの結果は、押したボタンにだけ出す -->
      <button
        v-for="target in DISPLAY_PAGES"
        :key="target.id"
        class="sidebar-card-actions__button"
        :class="{ 'is-success': statusOf(target) === 'success', 'is-error': statusOf(target) === 'error' }"
        type="button"
        @click="actions.copyDisplayUrl(target.id)"
      >
        {{ labelOf(target) }}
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
import { shellState } from '../../events/shell-state.js';
import { useShellActions } from '../../events/shell-actions.js';
import { DISPLAY_PAGES } from '../../lib/display-key.js';

const actions = useShellActions();
const statusOf = (target) => (shellState.copyTarget === target.id ? shellState.copyStatus : 'idle');
const labelOf = (target) => {
  const status = statusOf(target);
  if (status === 'success') return 'コピーしました';
  if (status === 'error') return 'コピーできません';
  return target.label;
};
</script>

<style scoped>
.sidebar-card{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem solid rgba(86,132,194,.45);
  background:linear-gradient(180deg, rgba(18,34,58,.82), rgba(8,18,32,.78));
  box-shadow:0 1rem 4rem rgba(4,12,28,.42), inset 0 0.0625rem 0 rgba(255,255,255,.05);
  color:#eaf2ff;
  backdrop-filter:blur(1rem);
}
.sidebar-card--action{
  appearance:none;
  width:100%;
  text-align:left;
  cursor:pointer;
  transition:border-color .25s ease, box-shadow .25s ease, transform .2s ease, background .3s ease;
  color:inherit;
}
.sidebar-card--action:hover:not(:disabled){
  border-color:rgba(132,188,248,.6);
  box-shadow:0 1rem 2rem rgba(12,32,64,.45);
  background:linear-gradient(180deg, rgba(26,48,80,.88), rgba(12,26,48,.82));
  transform:translateY(-0.125rem);
}
.sidebar-card--action:focus-visible{
  outline:0.125rem solid rgba(120,176,240,.9);
  outline-offset:0.125rem;
}
.sidebar-card--action:disabled{
  opacity:.55;
  cursor:not-allowed;
  transform:none;
  box-shadow:none;
}
.sidebar-card__title{
  margin:0;
  font-size:0.75rem;
  font-weight:600;
  letter-spacing:0.03125em;
  color:rgba(188,210,242,.82);
}
.sidebar-card__name{
  max-height: 3vh;
  margin:0;
  font-size:0.875rem;
  font-weight:700;
  letter-spacing:0.015625em;
  color:#f6f9ff;
}
.sidebar-card__stats{
  margin:0;
  display:grid;
  grid-template-columns:repeat(auto-fit, minmax(10vw, 1fr));
  gap:var(--space-related);
}
.sidebar-card__stat{
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:var(--space-related);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid rgba(72,116,180,.35);
  background:linear-gradient(180deg, rgba(16,28,48,.68), rgba(10,22,38,.62));
  font-size:0.75rem;
}
.sidebar-card__stat-label{
  color:rgba(198,214,236,.76);
}
.sidebar-card__stat-value{
  font-weight:600;
  font-size:0.75rem;
  font-variant-numeric:tabular-nums;
  color:#fdfcff;
}
.sidebar-card__placeholder{
  display:block;
  font-size:0.75rem;
  color:rgba(196,214,238,.7);
}
.sidebar-card-actions{
  display:flex;
  flex-wrap:wrap;
  justify-content:flex-end;
  gap:var(--space-related);
  margin:0;
}
.sidebar-card--with-actions{
  gap:var(--space-related);
}
.sidebar-card__main{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  width:100%;
  padding:0;
  border:none;
  background:none;
  color:inherit;
  font:inherit;
  text-align:left;
  cursor:pointer;
}
.sidebar-card__main:focus-visible{
  outline:var(--border-width-strong) solid var(--color-accent);
  outline-offset:var(--border-width-strong);
}
.sidebar-card-actions__button{
  min-width:0;
  font-size:var(--font-size-caption);
  font-weight:600;
  padding:var(--padding-chip);
  border-radius:var(--radius-chip);
  border:0.0625rem solid rgba(108,156,218,.45);
  color:rgba(222,234,255,.92);
  background:linear-gradient(180deg, rgba(20,32,56,.82), rgba(12,22,38,.78));
  transition:background .2s ease, border-color .2s ease, color .2s ease, transform .2s ease;
  cursor:pointer;
}
.sidebar-card-actions__button:hover:not(:disabled){
  border-color:rgba(132,188,248,.65);
  background:linear-gradient(180deg, rgba(26,44,74,.86), rgba(16,28,52,.82));
  color:#fff;
  transform:translateY(-0.0625rem);
}
.sidebar-card-actions__button:focus-visible{
  outline:0.125rem solid rgba(132,188,248,.8);
  outline-offset:0.125rem;
}
.sidebar-card-actions__button:disabled{
  opacity:.55;
  cursor:not-allowed;
  transform:none;
}
.sidebar-card-actions__button.is-success{
  border-color:rgba(96,206,148,.6);
  background:linear-gradient(180deg, rgba(18,48,36,.9), rgba(12,36,24,.82));
  color:rgba(224,255,240,.95);
}
.flow-selection-summary{
  font-size: 0.75rem;
  display:flex;
  width:100%;
  box-sizing:border-box;
  margin:0;
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  background:rgba(18,30,46,.8);
  border:0.0625rem solid rgba(60,96,143,.5);
  box-shadow:inset 0 0.0625rem 0 rgba(255,255,255,.05);
  flex-direction: column;
  gap: var(--space-inner);
}
.flow-selection-summary__item{
  margin:0;
  display:flex;
  gap:var(--space-inner);
}
.flow-selection-summary__label{
  width:4rem;
  flex-shrink:0;
  color:var(--muted);
}
</style>
