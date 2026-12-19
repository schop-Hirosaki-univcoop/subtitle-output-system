<!-- ScheduleDialogForm.vue: 「日程を追加・編集」のダイアログの中身（#flow-schedule-dialog の .modal-panel にマウントする）。
     開閉は EventAdminApp の openScheduleDialog・closeDialog、保存は handleScheduleFormSubmit が行う -->
<template>
  <form id="flow-schedule-form" @submit.prevent="actions.submit()">
    <div class="modal-header">
      <h2 id="flow-schedule-dialog-title">{{ isEdit ? '日程を編集' : '日程を追加' }}</h2>
    </div>
    <div class="modal-body">
      <div class="modal-field">
        <label for="flow-schedule-label-input">日程の表示名</label>
        <input
          id="flow-schedule-label-input"
          v-model="form.label"
          name="schedule-label"
          class="input"
          type="text"
          autocomplete="off"
          required
          data-autofocus
        >
      </div>
      <div class="modal-field">
        <label for="flow-schedule-location-input">場所</label>
        <input
          id="flow-schedule-location-input"
          v-model="form.location"
          name="schedule-location"
          class="input"
          type="text"
          list="flow-schedule-location-list"
          autocomplete="off"
          placeholder="会場や集合場所など"
        >
        <datalist id="flow-schedule-location-list">
          <option v-for="location in state.locations" :key="location" :value="location"></option>
        </datalist>
      </div>
      <div class="modal-field">
        <label for="flow-schedule-date-input">日付</label>
        <input
          id="flow-schedule-date-input"
          ref="dateInput"
          :value="form.date"
          name="schedule-date"
          class="input"
          type="date"
          required
          @input="pickScheduleDate($event.target.value)"
        >
      </div>
      <div class="modal-field">
        <div id="flow-schedule-dialog-calendar" class="dialog-calendar">
          <div class="dialog-calendar-header">
            <button class="dialog-calendar-nav" type="button" aria-label="前の月を表示" @click="state.month = shiftMonth(state.month, -1)">
              <span aria-hidden="true">‹</span>
            </button>
            <div class="dialog-calendar-title" aria-live="polite">{{ monthTitle(state.month) }}</div>
            <button class="dialog-calendar-nav" type="button" aria-label="次の月を表示" @click="state.month = shiftMonth(state.month, 1)">
              <span aria-hidden="true">›</span>
            </button>
          </div>
          <div class="dialog-calendar-weekdays" aria-hidden="true">
            <span v-for="weekday in WEEKDAYS" :key="weekday">{{ weekday }}</span>
          </div>
          <div class="dialog-calendar-grid" role="group" aria-label="日付を選択">
            <button
              v-for="cell in cells"
              :key="cell.key"
              type="button"
              class="dialog-calendar-date"
              :class="{ 'is-outside': cell.outside, 'is-today': cell.today, 'is-selected': cell.selected }"
              :aria-label="`${cell.key} を選択`"
              :aria-pressed="cell.selected ? 'true' : 'false'"
              @click="pick(cell.key)"
            >
              <span>{{ cell.day }}</span>
            </button>
          </div>
        </div>
      </div>
      <div class="modal-field">
        <label for="flow-schedule-start-input">開始時刻</label>
        <input id="flow-schedule-start-input" v-model="form.start" name="schedule-start" class="input" type="time" required>
      </div>
      <div class="modal-field">
        <label for="flow-schedule-end-input">終了時刻</label>
        <input
          id="flow-schedule-end-input"
          v-model="form.end"
          name="schedule-end"
          class="input"
          type="time"
          :min="form.start || null"
          required
        >
      </div>
      <p class="modal-helper">開始から終了の時刻は参加者の案内に使用されます。</p>
      <div class="modal-field">
        <label class="checkbox-label">
          <input id="flow-schedule-recruit-gl-input" v-model="form.recruitGl" name="schedule-recruit-gl" class="checkbox" type="checkbox">
          <span>GLを募集する</span>
        </label>
        <p class="modal-helper">練習用の日程など、GL募集を行わない場合はチェックを外してください。</p>
      </div>
      <p v-if="state.error" id="flow-schedule-error" class="form-error" role="alert">{{ state.error }}</p>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-ghost" data-dialog-dismiss="true">キャンセル</button>
      <button type="submit" class="btn btn-primary" :disabled="state.submitting">{{ isEdit ? '保存' : '追加' }}</button>
    </div>
  </form>
</template>

<script setup>
import { computed, inject, ref } from "vue";
import {
  SCHEDULE_DIALOG_KEY,
  scheduleDialogState as state,
  buildCalendarCells,
  monthTitle,
  shiftMonth,
  pickScheduleDate
} from "../../events/schedule-dialog-state.js";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

const actions = inject(SCHEDULE_DIALOG_KEY);
const form = computed(() => state.form);
const isEdit = computed(() => state.mode === "edit");
const cells = computed(() => buildCalendarCells(state.month, state.form.date));
const dateInput = ref(null);

/** カレンダーで日付を押したら、その日付を入れて日付の入力欄に移る */
function pick(key) {
  pickScheduleDate(key);
  dateInput.value?.focus();
}
</script>
