<!-- DictionaryList.vue: ルビ辞書の一覧（全選択と語数・語句の一覧）。行の形はイベント・日程の一覧と同じ -->
<template>
  <div class="dictionary-toolbar">
    <label class="chk">
      <input
        type="checkbox"
        :checked="state.allSelected"
        :indeterminate="state.someSelected"
        :disabled="!state.items.length"
        @change="actions.toggleAll($event.target.checked)"
      >
      全選択
    </label>
    <span class="dictionary-count" aria-live="polite">{{ state.countText }}</span>
  </div>
  <div class="cards-scroll">
    <EntityList
      :items="state.items"
      :selected-id="state.selectedId"
      :selected-ids="state.selectedIds"
      :ready="state.ready"
      removable
      label="ルビ辞書の語句"
      list-id="op-dictionary-list"
      option-id-prefix="op-dictionary-option-"
      empty-text="登録された語句はありません。「語句を追加」から登録してください。"
      @select="actions.select"
      @confirm="actions.edit"
      @toggle="actions.toggle"
      @remove="actions.remove()"
    />
  </div>
</template>

<script setup>
import EntityList from '../common/EntityList.vue';
import { useToolListsActions } from '../../operator/tool-lists-state.js';
import { dictionaryView as state } from '../../operator/dictionary.js';

const actions = useToolListsActions().dictionary;
</script>

<style scoped>
.dictionary-toolbar{
  display:flex;
  align-items:center;
  gap:var(--space-related);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid rgba(80,124,194,.34);
  background:linear-gradient(145deg, rgba(16,26,44,.8), rgba(10,18,32,.85));
  box-shadow:inset 0 0.0625rem 0 rgba(255,255,255,.05);
}
.dictionary-count{ margin-left:auto; font-size:0.75rem; color:var(--muted); }
</style>
