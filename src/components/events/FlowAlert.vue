<!-- FlowAlert.vue: 知らせ。エラーは赤、成功は緑、注意（一部だけ失敗など）は黄 -->
<template>
  <div class="hub-alert" :class="`hub-alert--${state.tone}`" role="alert" :hidden="!state.message">{{ state.message }}</div>
</template>

<script setup>
import { flowAlertState as state } from '../../events/flow-alert.js';
</script>

<style scoped>
.hub-alert--success{ --alert-color:var(--color-success); }
.hub-alert--warning{ --alert-color:var(--color-warn); }
</style>
