<!-- ScheduleConflictForm.vue: 日程の競合のダイアログの中身（AppDialogs.vue の #flow-schedule-conflict-dialog の中に置く）。
     開閉と判定は src/events/schedule-conflict.js が行う -->
<template>
  <form id="flow-schedule-conflict-form" class="modal-form" @submit.prevent="submitConflict()">
    <div class="modal-header">
      <h2 id="flow-schedule-conflict-title">ディスプレイの日程が異なります</h2>
    </div>
    <div class="modal-body">
      <p id="flow-schedule-conflict-description" class="modal-helper">{{ description }}</p>
      <div class="modal-field">
        <h3 id="flow-schedule-conflict-presence-heading" class="modal-label">各オペレーターが開いている日程（参考）</h3>
        <PresenceGroups
          id="flow-schedule-conflict-presence"
          aria-labelledby="flow-schedule-conflict-presence-heading"
          :groups="state.presence"
          empty-id="flow-schedule-conflict-presence-empty"
          empty-class="modal-helper"
          empty-text="他のオペレーターの選択情報はありません。"
        />
      </div>
      <fieldset id="flow-schedule-conflict-options" class="modal-field" aria-describedby="flow-schedule-conflict-description">
        <legend class="modal-label">対応を選んでください</legend>
        <label
          v-for="(choice, index) in choices"
          :key="choice.value"
          class="conflict-option"
          :class="{ 'is-selected': state.choice === choice.value }"
        >
          <input
            :id="`flow-schedule-conflict-option-${index}`"
            v-model="state.choice"
            type="radio"
            name="flow-schedule-conflict-choice"
            :value="choice.value"
            class="visually-hidden"
            required
          >
          <div class="conflict-option__header">
            <span class="conflict-option__title">{{ choice.title }}</span>
          </div>
          <div class="conflict-option__members">{{ choice.description }}</div>
        </label>
      </fieldset>
      <div v-if="state.error" id="flow-schedule-conflict-error" class="hub-alert hub-alert--error" role="alert">{{ state.error }}</div>
    </div>
    <div class="modal-footer">
      <button
        id="flow-schedule-conflict-confirm-button"
        type="submit"
        class="btn btn-primary"
        data-autofocus="true"
        :disabled="state.submitting"
        :aria-busy="state.submitting ? 'true' : null"
      >決定する</button>
    </div>
  </form>
</template>

<script setup>
import PresenceGroups from "../PresenceGroups.vue";
import { computed } from "vue";
import {
  scheduleConflictState as state,
  conflictDescription,
  conflictChoices
} from "../../events/schedule-conflict-state.js";

import { submitConflict } from "../../events/schedule-conflict.js";
const description = computed(() => conflictDescription(state));
const choices = computed(() => conflictChoices(state));
</script>

<style scoped>
#flow-schedule-conflict-options{
  margin:0;
  padding:0;
  border:0;
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
.conflict-option{
  list-style:none;
  padding:var(--padding-control);
  border:0.0625rem solid rgba(63,86,124,.55);
  border-radius:var(--radius-control);
  background:rgba(18,26,44,.65);
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  cursor:pointer;
  transition:border-color .18s ease, box-shadow .18s ease, background .18s ease;
}
.conflict-option:hover,
.conflict-option:focus-within{
  border-color:rgba(93,208,255,.6);
  box-shadow:0 0 0 0.125rem rgba(93,208,255,.18);
}
.conflict-option__header{
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-related);
  align-items:center;
}
.conflict-option__title{
  font-weight:600;
}
.conflict-option__members{
  font-size:0.75rem;
  color:var(--muted);
}
#flow-schedule-conflict-description{
  color:var(--muted);
}
#flow-schedule-conflict-error{
}
</style>
