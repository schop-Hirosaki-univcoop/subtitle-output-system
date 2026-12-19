<!-- ToastItem.vue: 知らせ（トースト）1つ。決まった時間で消える。マウスを乗せている間・フォーカスがある間は消えない -->
<template>
  <div
    class="toastify"
    :class="[`toastify-${item.type}`, { on: shown }]"
    :role="item.type === 'error' ? 'alert' : 'status'"
    :aria-live="item.type === 'error' ? 'assertive' : 'polite'"
    :aria-hidden="shown ? null : 'true'"
    tabindex="-1"
    ref="root"
    @pointerenter="pause"
    @pointerleave="resume"
    @focusin="pause"
    @focusout="resume"
    @transitionend.self="finishLeaving"
  >
    <div class="toastify__message">{{ item.message }}</div>
    <button type="button" class="toastify__close" aria-label="通知を閉じる" @click="dismissToast(item.id)">×</button>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { dismissToast, removeToast } from "../../operator/toast-state.js";

/** 消える動き（CSS の transition）が終わらなくても、この時間で外す */
const LEAVE_FALLBACK_MS = 320;

const props = defineProps({
  item: { type: Object, required: true }
});

const root = ref(null);
const shown = ref(false);
// 知らせが出る前にフォーカスがあった所（知らせの中にフォーカスがあるまま消えるとき、ここに戻す）
const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
let timer = 0;
let leaveTimer = 0;

function startTimer() {
  timer = window.setTimeout(() => dismissToast(props.item.id), props.item.duration);
}

function pause() {
  window.clearTimeout(timer);
  timer = 0;
}

function resume() {
  if (!timer && !props.item.leaving) {
    startTimer();
  }
}

function finishLeaving() {
  if (props.item.leaving) {
    removeToast(props.item.id);
  }
}

watch(
  () => props.item.leaving,
  (leaving) => {
    if (!leaving) return;
    pause();
    const active = document.activeElement;
    if (root.value && active instanceof HTMLElement && root.value.contains(active)) {
      if (previousFocus && previousFocus !== active && previousFocus.isConnected) {
        previousFocus.focus();
      } else {
        active.blur();
      }
    }
    shown.value = false;
    leaveTimer = window.setTimeout(finishLeaving, LEAVE_FALLBACK_MS);
  }
);

onMounted(() => {
  // 次の描画で .on を付けて、出てくる動きにする
  requestAnimationFrame(() => {
    shown.value = true;
  });
  startTimer();
});

onBeforeUnmount(() => {
  window.clearTimeout(timer);
  window.clearTimeout(leaveTimer);
});
</script>
