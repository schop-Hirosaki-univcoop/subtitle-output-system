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

<style scoped>
.entity-action-bar{
  position:sticky;
  bottom:0;
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  justify-content:space-between;
  gap:var(--space-item);
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem solid rgba(46,64,92,.7);
  background:linear-gradient(180deg, rgba(24,32,54,.88), rgba(13,19,32,.9));
  box-shadow:0 1rem 2rem rgba(0,0,0,.32);
  backdrop-filter:blur(0.5rem);
  transition:opacity .2s ease;
  width:100%;
  max-width:100%;
  box-sizing:border-box;
}
.entity-action-bar.is-idle{ opacity:.82; }
.entity-action-bar .action-panel__toolbar{
  display:flex;
  align-items:center;
  gap:var(--space-related);
  flex-wrap:wrap;
}
.entity-action-bar .action-panel__meta{
  font-size:0.75rem;
  color:var(--muted);
  margin-left:auto;
}
</style>
