<!-- PickupDialogs.vue: Pick Up Question の編集と、削除の確認のダイアログ（パネルの中に重ねる）。Esc・N で閉じる（入力欄にいるときは Esc だけ） -->
<template>
  <div
    id="op-pickup-edit-dialog"
    class="modal modal--inline"
    role="dialog"
    aria-modal="true"
    aria-labelledby="op-pickup-edit-dialog-title"
    :hidden="!state.edit.open"
    @keydown="onKeydown($event, actions.closeEdit, true)"
  >
    <div class="modal-backdrop" @click="actions.closeEdit()"></div>
    <div class="modal-panel">
      <div class="modal-header">
        <h2 id="op-pickup-edit-dialog-title">Pick Up Question を編集</h2>
      </div>
      <form class="modal-form" @submit.prevent="actions.submitEdit()">
        <div class="modal-body">
          <div class="modal-field">
            <label for="op-pickup-edit-question">質問内容</label>
            <textarea id="op-pickup-edit-question" v-model="state.edit.question" class="input" rows="6" required></textarea>
          </div>
          <div class="modal-field">
            <label for="op-pickup-edit-genre">ジャンル</label>
            <select id="op-pickup-edit-genre" v-model="state.edit.genre" class="input" required>
              <option v-for="genre in genreChoices(state.edit.genre)" :key="genre" :value="genre">{{ genre }}</option>
            </select>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" :disabled="state.edit.submitting" @click="actions.closeEdit()">キャンセル</button>
          <button type="submit" class="btn btn-primary" :disabled="state.edit.submitting">更新</button>
        </div>
      </form>
    </div>
  </div>
  <div
    id="op-pickup-confirm-dialog"
    class="modal modal--inline"
    role="dialog"
    aria-modal="true"
    aria-labelledby="op-pickup-confirm-dialog-title"
    :hidden="!state.confirm.open"
    @keydown="onKeydown($event, actions.closeConfirm, true)"
  >
    <div class="modal-backdrop" @click="actions.closeConfirm()"></div>
    <div class="modal-panel">
      <div class="modal-header">
        <h2 id="op-pickup-confirm-dialog-title">確認</h2>
      </div>
      <div class="modal-body">
        <p>{{ state.confirm.message }}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" :disabled="state.confirm.submitting" @click="actions.closeConfirm()">キャンセル</button>
        <button
          id="op-pickup-confirm-accept-button"
          type="button"
          class="btn btn-danger"
          :disabled="state.confirm.submitting"
          @click="actions.acceptDelete()"
        >
          削除する
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { pickupState as state, usePickupActions, genreChoices } from '../../operator/pickup-state.js';
import { closeOnDialogKey as onKeydown } from '../../operator/dialog-keys.js';

const actions = usePickupActions();
</script>
