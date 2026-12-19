<!-- ToastStack.vue: オペレーター画面の知らせ（トースト）を右上に重ねて出す。足すのは src/operator/toast-state.js の showToast -->
<template>
  <div v-if="state.items.length" id="app-toast-stack" class="toast-stack" role="region" aria-live="polite" aria-label="通知">
    <ToastItem v-for="item in state.items" :key="item.id" :item="item" />
  </div>
</template>

<script setup>
import ToastItem from "./ToastItem.vue";
import { toastState as state } from "../../operator/toast-state.js";
</script>

<style scoped>
.toast-stack {
  position: fixed;
  top: clamp(1rem, 2.2vw,2rem);
  right: clamp(1rem, 3vw,2rem);
  display: flex;
  flex-direction: column;
  gap: var(--space-item);
  width: min(32rem, calc(100vw - 2rem));
  z-index: 2000;
  pointer-events: none;
}
@media (max-width: 32em) {
  .toast-stack {
      top: auto;
      bottom: clamp(1rem, 2.6vh,2rem);
      right: 50%;
      transform: translateX(50%);
      width: min(90vw, 32rem);
      align-items: stretch;
    }
}
</style>
