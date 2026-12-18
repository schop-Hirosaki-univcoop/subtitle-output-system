<!-- EntityActionBar.vue: 一覧の下の操作（選んだものの編集・削除、チェックしたものの一括削除） -->
<template>
  <div class="action-panel" :class="{ 'is-idle': !selectedLabel && !checkedCount }">
    <div class="action-panel__toolbar">
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!canActOnSelected" @click="emit('edit')">編集</button>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!canActOnSelected" @click="emit('delete')">削除</button>
      <!-- 一覧ごとの追加の操作（日程の「質問フォームのURLをコピー」など） -->
      <slot name="toolbar" :can-act-on-selected="canActOnSelected" />
    </div>
    <span class="action-panel__meta">{{ info }}</span>
    <div class="action-panel-right">
      <button v-if="checkedCount" class="btn btn-danger btn-sm" type="button" @click="emit('delete-checked')">選択項目を削除</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  selectedLabel: { type: String, default: '' },
  checkedCount: { type: Number, default: 0 },
  /** 何も選んでいないときの案内（「イベントを選択してください」など） */
  placeholder: { type: String, required: true }
});
const emit = defineEmits(['edit', 'delete', 'delete-checked']);

// チェックしているときは、一括の操作だけにする（どれを編集するのか分かりにくいため）
const canActOnSelected = computed(() => Boolean(props.selectedLabel) && props.checkedCount === 0);
const info = computed(() => {
  if (props.checkedCount) return `${props.checkedCount}件を選択中`;
  return props.selectedLabel || props.placeholder;
});
</script>
