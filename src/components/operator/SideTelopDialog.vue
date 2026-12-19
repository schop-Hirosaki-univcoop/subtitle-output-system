<!-- SideTelopDialog.vue: 右サイドテロップの文言を追加・編集するダイアログ。開閉は operator の openDialog・closeDialog（N で閉じる）で行う -->
<template>
  <div
    id="side-telop-dialog"
    ref="dialog"
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby="side-telop-dialog-title"
    hidden
  >
    <div class="modal-backdrop" @click="actions.closeDialog()"></div>
    <div class="modal-panel">
      <form class="modal-form" novalidate @submit.prevent="actions.submitDialog()">
        <div class="modal-header">
          <h2 id="side-telop-dialog-title">{{ state.dialog.editing ? '右サイドテロップを編集' : '右サイドテロップを追加' }}</h2>
        </div>
        <div class="modal-body">
          <div class="modal-field">
            <label for="side-telop-dialog-text">文言</label>
            <textarea
              id="side-telop-dialog-text"
              v-model="state.dialog.text"
              class="input"
              rows="4"
              placeholder="右サイドテロップに表示する文言を入力"
              required
              data-autofocus
            ></textarea>
          </div>
          <p class="form-error" role="alert" :hidden="!state.dialog.error">{{ state.dialog.error }}</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" @click="actions.closeDialog()">キャンセル</button>
          <button type="submit" class="btn btn-primary">{{ state.dialog.editing ? '更新' : '追加' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { sideTelopState as state, useSideTelopActions } from '../../operator/side-telop-state.js';

const actions = useSideTelopActions();
const dialog = ref(null);

onMounted(() => {
  if (dialog.value) actions.registerDialog(dialog.value);
});
</script>
