<!-- DictionaryActionBar.vue: ルビ辞書の一覧の下の操作（イベント・日程と同じバーに、有効・無効の切り替えを足す） -->
<template>
  <EntityActionBar
    id="op-dictionary-action-panel"
    :selected-label="state.selectedLabel"
    :selected-count="state.selectedIds.length"
    placeholder="語句を選択してください"
    @edit="actions.edit()"
    @delete="actions.remove()"
    @delete-selection="actions.removeSelection()"
  >
    <template #toolbar>
      <!-- 選んでいる語句すべてに効く -->
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!state.canEnable" @click="actions.enable()">有効にする</button>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!state.canDisable" @click="actions.disable()">無効にする</button>
    </template>
  </EntityActionBar>
</template>

<script setup>
import EntityActionBar from '../common/EntityActionBar.vue';
import { useToolListsActions } from '../../operator/tool-lists-state.js';
import { dictionaryView as state } from '../../operator/dictionary.js';

const actions = useToolListsActions().dictionary;
</script>
