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
