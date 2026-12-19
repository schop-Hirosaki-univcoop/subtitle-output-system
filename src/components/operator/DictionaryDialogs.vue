<!-- DictionaryDialogs.vue: ルビ辞書のパネルの、読み込み中の表示と、語句の追加・編集・削除の確認のダイアログ。
  ダイアログはパネルの中に重ねる（modal--inline）。Esc で閉じる。編集と確認は N でも閉じる（入力欄にいるときは Esc だけ） -->
<template>
  <ToolLoader
    :visible="view.loader.visible"
    :steps="DICTIONARY_LOADER_STEPS"
    :step="view.loader.step"
    steps-label="辞書の初期化ステップ"
  />
  <BaseDialog id="op-dictionary-confirm-dialog" labelledby="op-dictionary-confirm-dialog-title" variant="inline" :hidden="!state.confirm.open" @dismiss="actions.answerConfirm(false)" @keydown="onKeydown($event, () => actions.answerConfirm(false), true)">
    <div class="modal-header">
      <h2 id="op-dictionary-confirm-dialog-title">{{ state.confirm.title }}</h2>
    </div>
    <div class="modal-body">
      <p>{{ state.confirm.message }}</p>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-ghost" @click="actions.answerConfirm(false)">{{ state.confirm.cancelLabel }}</button>
      <button id="op-dictionary-confirm-accept-button" type="button" class="btn btn-danger" @click="actions.answerConfirm(true)">
        {{ state.confirm.confirmLabel }}
      </button>
    </div>
  </BaseDialog>
  <BaseDialog id="op-dictionary-add-dialog" labelledby="op-dictionary-add-dialog-title" variant="inline" :hidden="!state.add.open" @dismiss="actions.closeAdd()" @keydown="onKeydown($event, actions.closeAdd, false)">
    <div class="modal-header">
      <h2 id="op-dictionary-add-dialog-title">語句を追加</h2>
    </div>
    <form class="modal-form" @submit.prevent="actions.submitAdd()">
      <div class="modal-body">
        <div class="modal-field">
          <label for="op-new-term">単語</label>
          <input id="op-new-term" v-model="state.add.term" class="input" type="text" maxlength="50" required>
        </div>
        <div class="modal-field">
          <label for="op-new-ruby">ルビ</label>
          <input id="op-new-ruby" v-model="state.add.ruby" class="input" type="text" maxlength="100" required>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" @click="actions.closeAdd()">キャンセル</button>
        <button type="submit" class="btn btn-primary">追加</button>
      </div>
    </form>
  </BaseDialog>
  <BaseDialog id="op-dictionary-edit-dialog" labelledby="op-dictionary-edit-dialog-title" variant="inline" :hidden="!state.edit.open" @dismiss="actions.closeEdit()" @keydown="onKeydown($event, actions.closeEdit, true)">
    <div class="modal-header">
      <h2 id="op-dictionary-edit-dialog-title">語句を編集</h2>
    </div>
    <form class="modal-form" @submit.prevent="actions.submitEdit()">
      <div class="modal-body">
        <div class="modal-field">
          <label for="op-dictionary-edit-term">単語</label>
          <input id="op-dictionary-edit-term" v-model="state.edit.term" class="input" type="text" maxlength="50" required>
        </div>
        <div class="modal-field">
          <label for="op-dictionary-edit-ruby">ルビ</label>
          <input id="op-dictionary-edit-ruby" v-model="state.edit.ruby" class="input" type="text" maxlength="100" required>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" :disabled="state.edit.submitting" @click="actions.closeEdit()">キャンセル</button>
        <button type="submit" class="btn btn-primary" :disabled="state.edit.submitting">更新</button>
      </div>
    </form>
  </BaseDialog>
</template>

<script setup>
import BaseDialog from "../BaseDialog.vue";
import ToolLoader from './ToolLoader.vue';
import { dictionaryState as state, useDictionaryDialogsActions, DICTIONARY_LOADER_STEPS } from '../../operator/dictionary-state.js';
import { dictionaryView as view } from '../../operator/dictionary.js';
import { closeOnDialogKey as onKeydown } from '../../operator/dialog-keys.js';

const actions = useDictionaryDialogsActions();
</script>
