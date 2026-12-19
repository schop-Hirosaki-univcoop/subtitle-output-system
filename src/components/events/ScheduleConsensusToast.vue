<!-- ScheduleConsensusToast.vue: 「テロップ操作は○○で進行します」の知らせの中身（#flow-schedule-consensus-toast にマウントする）。
     出し入れは scripts/events/managers/ui-renderer.js の showScheduleConsensusToast・hideScheduleConsensusToast -->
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
