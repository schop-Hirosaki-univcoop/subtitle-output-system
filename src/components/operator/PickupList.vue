<!-- PickupList.vue: Pick Up Question の一覧。行の形はイベント・日程の一覧と同じ（1件だけ選ぶ） -->
<template>
  <EntityList
    :items="state.items"
    :selected-id="state.selectedId"
    :ready="state.ready"
    :multiselect="false"
    removable
    label="Pick Up Question"
    list-id="op-pickup-list"
    option-id-prefix="op-pickup-option-"
    empty-text="条件に一致する Pick Up Question がありません。質問を追加するか、別のジャンルを選択してください。"
    @select="actions.select"
    @confirm="actions.edit"
    @remove="actions.remove"
  />
</template>

<script setup>
import EntityList from '../common/EntityList.vue';
import { useToolListsActions } from '../../operator/tool-lists-state.js';
import { pickupView as state } from '../../operator/pickup.js';

const actions = useToolListsActions().pickup;
</script>
