<!-- ScheduleConflictForm.vue: 日程の競合のダイアログの中身（#flow-schedule-conflict-dialog の .modal-panel にマウントする）。
     開閉と判定は EventScheduleConflictManager（schedule-conflict-manager.js）が行う -->
<template>
  <form id="flow-schedule-conflict-form" class="modal-form" @submit.prevent="actions.submit()">
    <div class="modal-header">
      <h2 id="flow-schedule-conflict-title">ディスプレイの日程が異なります</h2>
    </div>
    <div class="modal-body">
      <p id="flow-schedule-conflict-description" class="modal-helper">{{ description }}</p>
      <div class="modal-field">
        <h3 id="flow-schedule-conflict-presence-heading" class="modal-label">各オペレーターが開いている日程（参考）</h3>
        <ul
          v-if="state.presence.length"
          id="flow-schedule-conflict-presence"
          class="channel-presence-list"
          aria-labelledby="flow-schedule-conflict-presence-heading"
        >
          <li v-for="group in state.presence" :key="group.key" class="channel-presence-group">
            <div class="channel-presence-group__label">{{ group.label }}</div>
            <div class="channel-presence-group__names">
              <span v-for="member in group.members" :key="member.key" class="channel-presence-group__name">
                {{ member.name }}<span v-if="member.isSelf" class="channel-presence-self">自分</span>
              </span>
            </div>
          </li>
        </ul>
        <p v-else id="flow-schedule-conflict-presence-empty" class="modal-helper" aria-live="polite">他のオペレーターの選択情報はありません。</p>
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
import { computed, inject } from "vue";
import {
  SCHEDULE_CONFLICT_KEY,
  scheduleConflictState as state,
  conflictDescription,
  conflictChoices
} from "../../events/schedule-conflict-state.js";

const actions = inject(SCHEDULE_CONFLICT_KEY);
const description = computed(() => conflictDescription(state));
const choices = computed(() => conflictChoices(state));
</script>
