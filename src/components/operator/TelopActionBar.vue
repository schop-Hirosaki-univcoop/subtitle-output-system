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
import { telopControlsState as state, useTelopControlsActions } from '../../operator/telop-controls-state.js';
import { actionPanel as action } from '../../operator/telop-view.js';

const actions = useTelopControlsActions();
</script>

<style scoped>
#op-action-panel{
  flex-wrap:wrap;
  align-items:flex-start;
  gap:var(--space-related);
}
#op-action-panel #op-selected-info{
  flex:1 1 100%;
  order:10;
  color:var(--muted);
}
.operator-embedded #op-action-panel{
  position:static;
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related);
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  background:linear-gradient(182deg, rgba(18,30,52,.9), rgba(10,18,34,.92));
  border:0.0625rem solid rgba(58,104,168,.45);
  box-shadow:0 1rem 2rem rgba(0,0,0,.32), inset 0 0.0625rem 0 rgba(255,255,255,.04);
  backdrop-filter:blur(1rem);
}
.operator-embedded #op-action-panel #op-selected-info{
  order:40;
  margin-left:auto;
  padding:0;
  color:#c6d7f0;
  font-size:0.75rem;
  line-height:1.25;
}
@media (max-width: 64em) {
  .operator-embedded #op-action-panel{
      flex-direction:column;
      align-items:stretch;
    }
  .operator-embedded #op-action-panel #op-selected-info{
      order:60;
      margin-left:0;
      padding:0;
    }
}
@media (max-width: 32em) {
  .operator-embedded #op-action-panel{
      grid-template-columns:repeat(auto-fit, minmax(8rem, 1fr));
    }
}
</style>
