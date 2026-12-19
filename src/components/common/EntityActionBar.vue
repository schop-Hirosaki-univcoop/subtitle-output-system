<!-- EntityActionBar.vue: 一覧の下の操作
  1件を選んでいるとき：編集・削除など。2件以上のとき：「N件を選択中」と一括の削除だけ -->
<template>
  <div class="action-panel entity-action-bar" :class="{ 'is-idle': !selectedCount }">
    <div class="action-panel__toolbar">
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!canActOnSelected" @click="emit('edit')">編集</button>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!canActOnSelected" @click="emit('delete')">削除</button>
      <!-- 一覧ごとの追加の操作（日程の「質問フォームのURLをコピー」など） -->
      <slot name="toolbar" :can-act-on-selected="canActOnSelected" />
    </div>
    <span class="action-panel__meta">{{ info }}</span>
    <div class="action-panel-right">
      <button v-if="selectedCount > 1" class="btn btn-danger btn-sm" type="button" @click="emit('delete-selection')">選択項目を削除</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  /** 選択中の名前（1件のとき） */
  selectedLabel: { type: String, default: '' },
  /** 選ばれている数 */
  selectedCount: { type: Number, default: 0 },
  /** 何も選んでいないときの案内（「イベントを選択してください」など） */
  placeholder: { type: String, required: true }
});
const emit = defineEmits(['edit', 'delete', 'delete-selection']);

// 2件以上のときは、一括の操作だけにする（どれを編集するのか分からないため）
const canActOnSelected = computed(() => props.selectedCount === 1 && Boolean(props.selectedLabel));
const info = computed(() => {
  if (props.selectedCount > 1) return `${props.selectedCount}件を選択中`;
  return props.selectedLabel || props.placeholder;
});
</script>
