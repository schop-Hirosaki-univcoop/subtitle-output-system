<!-- EventDialog.vue: イベントの追加・編集のダイアログ。開け閉めは dialog-state.js（managed）、保存は events のパネルの操作（submitEventDialog） -->
<template>
  <BaseDialog id="flow-event-dialog" labelledby="flow-event-dialog-title" managed @dismiss="actions.closeEventDialog()">
    <form id="flow-event-form" @submit.prevent="actions.submitEventDialog()">
      <div class="modal-header">
        <h2 id="flow-event-dialog-title">{{ editing ? 'イベントを編集' : 'イベントを追加' }}</h2>
      </div>
      <div class="modal-body">
        <div class="modal-field">
          <label for="flow-event-name-input">イベント名</label>
          <input
            id="flow-event-name-input"
            v-model="state.name"
            name="event-name"
            class="input"
            type="text"
            autocomplete="off"
            required
            data-autofocus
          >
        </div>
        <p class="modal-helper">イベント名を入力してください。</p>
        <p class="form-error" role="alert" :hidden="!state.error">{{ state.error }}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" @click="actions.closeEventDialog()">キャンセル</button>
        <button type="submit" class="btn btn-primary" :disabled="state.saving">{{ editing ? '更新' : '追加' }}</button>
      </div>
    </form>
  </BaseDialog>
</template>

<script setup>
import { computed } from "vue";
import BaseDialog from "../BaseDialog.vue";
import { eventDialogState as state } from "../../events/event-dialog-state.js";
import { useEventsPanelActions } from "../../events/events-panel-state.js";

const actions = useEventsPanelActions();
const editing = computed(() => state.mode === "edit");
</script>
