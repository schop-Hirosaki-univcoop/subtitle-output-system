<!-- ConfirmDialogContent.vue: 確認のダイアログの中身（見出し・説明・ボタン）。外枠の .modal は HTML に置いたまま（開閉は各 app が行う） -->
<template>
  <div class="modal-header">
    <h2 :id="`${dialog.idPrefix}-confirm-dialog-title`">{{ dialog.state.title }}</h2>
  </div>
  <div class="modal-body">
    <p :id="`${dialog.idPrefix}-confirm-dialog-message`">{{ dialog.state.description }}</p>
  </div>
  <div class="modal-footer">
    <button :id="`${dialog.idPrefix}-confirm-cancel-button`" type="button" class="btn btn-ghost" @click="dialog.cancel()">
      {{ dialog.state.cancelLabel }}
    </button>
    <button
      :id="`${dialog.idPrefix}-confirm-accept-button`"
      type="button"
      class="btn"
      :class="dialog.state.tone === 'danger' ? 'btn-danger' : 'btn-primary'"
      @click="dialog.accept()"
    >
      {{ dialog.state.confirmLabel }}
    </button>
  </div>
</template>

<script setup>
import { useConfirmDialog } from "../shared/confirm-dialog-state.js";

const dialog = useConfirmDialog();
</script>
