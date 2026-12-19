<!-- ToolLoader.vue: ツールのパネルの「読み込み中」の表示（段階の一覧つき）。ルビ辞書と Pick Up Question で使う -->
<template>
  <div class="loading-overlay" aria-live="polite" :hidden="!visible">
    <div class="loading-backdrop"></div>
    <div class="loading-panel" role="status" aria-label="読み込み中">
      <div class="spinner" aria-hidden="true"></div>
      <div class="loading-text"><span>{{ (steps[step] || steps[0]).message }}</span></div>
      <div class="loading-sub">数秒かかる場合があります</div>
      <ol class="loader-steps" :aria-label="stepsLabel">
        <li
          v-for="(item, index) in steps"
          :key="item.label"
          :data-step="index"
          :class="{ current: index === step, done: index < step }"
        >
          {{ item.label }}
        </li>
      </ol>
    </div>
  </div>
</template>

<script setup>
defineProps({
  visible: { type: Boolean, default: false },
  /** [{ label, message }] */
  steps: { type: Array, required: true },
  step: { type: Number, default: 0 },
  stepsLabel: { type: String, default: '初期化ステップ' }
});
</script>
