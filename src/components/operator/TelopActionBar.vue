<!-- TelopActionBar.vue: テロップ操作パネルの下の操作（送出・送出クリア・未回答へ戻す・原稿修正、チェックしたものをまとめて未回答に戻す） -->
<template>
  <div v-show="state.shown" id="op-action-panel" class="action-panel" :data-selection="action.mode">
    <template v-if="action.mode !== 'multi'">
      <button v-if="action.showDisplay" class="btn btn-primary" type="button" :disabled="action.displayDisabled" @click="actions.display()">送出</button>
      <button v-if="action.showClear" class="btn btn-danger" type="button" :disabled="action.clearDisabled" @click="actions.clear()">送出クリア</button>
      <button class="btn" type="button" :disabled="action.unanswerDisabled" @click="actions.unanswer()">未回答へ戻す</button>
      <button class="btn" type="button" :disabled="action.editDisabled" @click="actions.edit()">原稿修正</button>
    </template>
    <span id="op-selected-info">{{ action.info }}</span>
    <div v-if="action.mode === 'multi'" class="action-panel-right">
      <button class="btn btn-ghost" type="button" :disabled="action.batchDisabled" @click="actions.batchUnanswer()">選択項目を未回答へ戻す</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { telopControlsState as state, useTelopControlsActions } from '../../operator/telop-controls-state.js';

const actions = useTelopControlsActions();
const action = computed(() => state.action);
</script>
