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
