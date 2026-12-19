<!-- PickupActionBar.vue: Pick Up Question の一覧の下の操作（イベント・日程と同じバー） -->
<template>
  <EntityActionBar
    id="op-pickup-action-panel"
    :selected-label="state.selectedLabel"
    :selected-count="state.selectedId ? 1 : 0"
    placeholder="質問を選択してください"
    @edit="actions.edit()"
    @delete="actions.remove()"
  />
</template>

<script setup>
import EntityActionBar from '../common/EntityActionBar.vue';
import { useToolListsActions } from '../../operator/tool-lists-state.js';
import { pickupView as state } from '../../operator/pickup.js';

const actions = useToolListsActions().pickup;
</script>
