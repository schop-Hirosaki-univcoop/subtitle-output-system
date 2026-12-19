<!-- FlowStepper.vue: イベント → 日程 → テロップ操作 の進み具合。押すとそのステップへ戻れる -->
<template>
  <ol class="flow-progress" aria-label="進行ステップ">
    <li
      v-for="(step, index) in shellState.steps"
      :key="step.id"
      class="flow-progress__item"
      :class="{ 'is-active': step.active, 'is-complete': step.complete }"
      :aria-current="step.active ? 'step' : undefined"
    >
      <button type="button" class="flow-progress__button" :disabled="!step.enabled" @click="actions.showPanel(step.panel)">
        <span class="flow-progress__step">{{ index + 1 }}</span>
        <span class="flow-progress__label">{{ step.label }}</span>
      </button>
    </li>
  </ol>
</template>

<script setup>
import { shellState } from '../../events/shell-state.js';
import { useShellActions } from '../../events/shell-actions.js';

const actions = useShellActions();
</script>

<style scoped>
.flow-progress{
  display:flex;
  gap:var(--space-related);
  align-items:center;
  justify-content:center;
  flex-wrap:wrap;
  list-style:none;
  margin:0 auto;
  padding:0;
}
.flow-progress__item{
  display:flex;
  border-radius:var(--radius-pill);
  background:rgba(15,26,43,.6);
  color:var(--color-text-muted);
  border:var(--border-width) solid rgba(72,107,146,.4);
  transition:background .25s ease, color .25s ease, border-color .25s ease, transform .25s ease;
}
.flow-progress__button{
  display:flex;
  align-items:center;
  gap:var(--space-inner);
  padding:var(--padding-chip);
  border:none;
  border-radius:inherit;
  background:none;
  color:inherit;
  font:inherit;
  font-size:var(--font-size-body);
  cursor:pointer;
}
.flow-progress__button:disabled{
  cursor:default;
}
.flow-progress__item:has(.flow-progress__button:not(:disabled)):hover{
  border-color:var(--color-standby);
}
.flow-progress__button:focus-visible{
  outline:var(--border-width-strong) solid var(--color-accent);
  outline-offset:var(--border-width-strong);
}
.flow-progress__step{
  display:inline-flex;
  align-items:center;
  justify-content:center;
  width:1rem;
  height:1rem;
  border-radius:50%;
  background:rgba(255,255,255,.08);
  font-weight:600;
  font-size:var(--font-size-caption);
}
.flow-progress__label{
  font-weight:500;
}
@media (max-width: 32em) {
  .flow-progress{
      gap:var(--space-related);
    }
  .flow-progress__item{
      padding:var(--padding-chip);
    }
}
</style>
