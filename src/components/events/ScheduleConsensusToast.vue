<!-- ScheduleConsensusToast.vue: 「テロップ操作は○○で進行します」の知らせの中身（AppDialogs.vue の #flow-schedule-consensus-toast の中に置く）。
     出し入れは consensus-toast-state.js の showConsensusToast（3秒で消える） -->
<template>
  <template v-if="state.label || state.range || state.byline">
    <div>{{ consensusToastTitle(state.label) }}</div>
    <div v-if="state.range" class="flow-consensus-toast__range">{{ state.range }}</div>
    <div v-if="state.byline" class="flow-consensus-toast__byline">確定: {{ state.byline }}</div>
  </template>
</template>

<script setup>
import { consensusToastState as state, consensusToastTitle } from "../../events/consensus-toast-state.js";
</script>

<style scoped>
.flow-consensus-toast__range{
  font-size:0.75rem;
  font-weight:400;
  color:var(--muted);
}
.flow-consensus-toast__byline{
  font-size:0.75rem;
  font-weight:400;
  color:var(--muted);
}
</style>
