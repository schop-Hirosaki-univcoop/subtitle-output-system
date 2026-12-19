<!-- TelopSelectAll.vue: 質問の一覧の全選択（一覧に対する操作なので、一覧の見出しの側に置く） -->
<template>
  <label class="chk">
    <input
      id="op-select-all-checkbox"
      type="checkbox"
      :checked="selectAll.checked"
      :indeterminate="selectAll.indeterminate"
      @change="actions.selectAll($event.target.checked)"
    >
    全選択
  </label>
</template>

<script setup>
import { useTelopControlsActions } from '../../operator/telop-controls-state.js';
import { selectAllState as selectAll } from '../../operator/question-list.js';

const actions = useTelopControlsActions();
</script>
