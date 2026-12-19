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

<style scoped>
.toastify {
  display: flex;
  align-items: center;
  gap: var(--space-related);
  padding: var(--padding-surface);
  color: #fff;
  background: linear-gradient(135deg, #73a5ff, #5477f5);
  box-shadow: 0 0.25rem 0.5rem -0.0625rem rgba(0, 0, 0, 0.12), 0 0.5rem 2rem -0.25rem rgba(77, 96, 232, 0.3);
  border-radius: var(--radius-surface);
  opacity: 0;
  transform: translateY(-1rem);
  transition: opacity .28s ease, transform .32s ease;
  pointer-events: auto;
}
.toastify:focus-visible {
  outline: 0.125rem solid color-mix(in srgb, rgba(0, 234, 255, 0.8) 60%, transparent);
  outline-offset: 0.25rem;
}
.toastify__message {
  flex: 1 1 auto;
  font-weight: 500;
  line-height: 1.5;
}
.toastify__close {
  flex: 0 0 auto;
  appearance: none;
  border: none;
  background: rgba(12, 22, 38, 0.25);
  color: inherit;
  width: 2rem;
  height: 2rem;
  border-radius: 64rem;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color .2s ease, transform .2s ease;
}
.toastify__close:hover,
.toastify__close:focus-visible {
  background: rgba(12, 22, 38, 0.4);
  transform: scale(1.05);
}
.toastify-success {
  background: linear-gradient(135deg, #77dd77, #4CAF50);
}
.toastify-error {
  background: linear-gradient(135deg, #ff6b6b, #f06595);
}
.toastify-warning {
  color: #2b1d00;
  background: linear-gradient(135deg, #ffd88a, var(--color-warn));
}
@media (max-width: 32em) {
  .toastify {
      transform: translateY(1rem);
    }
}
@media (prefers-reduced-motion: reduce) {
  .toastify {
      transition: none;
      transform: none !important;
    }
}
</style>
