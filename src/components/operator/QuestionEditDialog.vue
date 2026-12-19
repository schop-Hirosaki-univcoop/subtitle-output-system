<!-- QuestionEditDialog.vue: 選んでいる質問の原稿を直すダイアログ。開閉は src/events/dialog-state.js（N・Esc で閉じる） -->
<template>
  <BaseDialog :id="QUESTION_EDIT_DIALOG_ID" managed labelledby="op-edit-dialog-title" @dismiss="closeQuestionEdit()">
    <form class="modal-form" novalidate @submit.prevent="submitQuestionEdit()">
      <div class="modal-header">
        <h2 id="op-edit-dialog-title">質問原稿の編集</h2>
      </div>
      <div class="modal-body">
        <div class="modal-field">
          <label for="op-edit-textarea">質問内容</label>
          <textarea id="op-edit-textarea" v-model="state.text" class="input" rows="8" data-autofocus></textarea>
        </div>
        <p class="modal-helper">送出前に内容を整えてください。更新するとディスプレイにも即座に反映されます。</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" @click="closeQuestionEdit()">キャンセル</button>
        <button type="submit" class="btn btn-primary" :disabled="state.submitting">更新</button>
      </div>
    </form>
  </BaseDialog>
</template>

<script setup>
import BaseDialog from "../BaseDialog.vue";
import {
  questionEditState as state,
  QUESTION_EDIT_DIALOG_ID,
  closeQuestionEdit,
  submitQuestionEdit
} from "../../operator/question-edit.js";
</script>
