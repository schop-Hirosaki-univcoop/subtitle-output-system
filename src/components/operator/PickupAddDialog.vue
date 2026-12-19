<!-- PickupAddDialog.vue: Pick Up Question を追加するダイアログ（画面全体に重ねる）。Esc・N で閉じる（入力欄にいるときは Esc だけ。送っている間は閉じない） -->
<template>
  <div
    id="op-pickup-add-dialog"
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby="op-pickup-add-dialog-title"
    :hidden="!state.add.open"
    @keydown="onKeydown($event, close, true)"
  >
    <div class="modal-backdrop" @click="close"></div>
    <div class="modal-panel">
      <form class="modal-form" @submit.prevent="actions.submitAdd()">
        <div class="modal-header">
          <h2 id="op-pickup-add-dialog-title">Pick Up Question を追加</h2>
        </div>
        <div class="modal-body pickup-add-body">
          <div class="modal-field">
            <label for="op-pickup-question">質問内容</label>
            <textarea id="op-pickup-question" v-model="state.add.question" class="input" rows="6" placeholder="質問内容" required></textarea>
          </div>
          <div class="modal-field">
            <label for="op-pickup-genre">ジャンル</label>
            <select id="op-pickup-genre" v-model="state.add.genre" class="input" required>
              <option v-for="genre in GENRE_OPTIONS" :key="genre" :value="genre">{{ genre }}</option>
            </select>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" :disabled="state.add.submitting" @click="close">キャンセル</button>
          <button type="submit" class="btn btn-primary" :disabled="state.add.submitting">追加</button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { pickupState as state, usePickupActions } from '../../operator/pickup-state.js';
import { GENRE_OPTIONS } from '../../../scripts/operator/constants.js';
import { closeOnDialogKey as onKeydown } from '../../operator/dialog-keys.js';

const actions = usePickupActions();

function close() {
  if (!state.add.submitting) actions.closeAdd();
}
</script>
