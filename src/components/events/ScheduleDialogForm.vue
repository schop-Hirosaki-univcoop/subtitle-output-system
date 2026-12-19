<!-- ScheduleDialogForm.vue: 「日程を追加・編集」のダイアログの中身（AppDialogs.vue の #flow-schedule-dialog の中に置く）。
     開くのと保存は src/events/flow.js の openScheduleDialog・submitScheduleDialog -->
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
          required
        >
      </div>
      <p class="modal-helper">開始から終了の時刻は参加者の案内に使用されます。終了が開始より前の時刻なら、翌日の時刻になります（夜の部など）。</p>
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
      <button type="button" class="btn btn-ghost" @click="actions.close()">キャンセル</button>
      <button type="submit" class="btn btn-primary" :disabled="state.submitting">{{ isEdit ? '更新' : '追加' }}</button>
    </div>
  </form>
</template>

<script setup>
import { computed, ref } from "vue";
import {
  useScheduleDialogActions,
  scheduleDialogState as state,
  buildCalendarCells,
  monthTitle,
  shiftMonth,
  pickScheduleDate
} from "../../events/schedule-dialog-state.js";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

const actions = useScheduleDialogActions();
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

<style scoped>
.schedule-label{
  font-weight:600;
  letter-spacing:0.0625em;
}
.dialog-calendar{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.dialog-calendar-header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:var(--space-related);
}
.dialog-calendar-title{
  flex:1 1 auto;
  text-align:center;
  font-weight:600;
  letter-spacing:0.03125em;
}
.dialog-calendar-nav{
  flex:0 0 auto;
  width:2rem;
  height:2rem;
  display:grid;
  place-items:center;
  border-radius:64rem;
  border:0.0625rem solid rgba(72,102,140,.6);
  background:linear-gradient(180deg, rgba(24,36,54,.95), rgba(16,24,38,.9));
  color:inherit;
  font-size:1rem;
  cursor:pointer;
  transition:background .18s ease, border-color .18s ease, transform .18s ease;
}
.dialog-calendar-nav:hover:not(:disabled){
  border-color:rgba(30,200,255,.6);
  background:linear-gradient(180deg, rgba(32,52,78,.95), rgba(20,32,50,.9));
  transform:translateY(-0.0625rem);
}
.dialog-calendar-nav:active:not(:disabled){
  transform:translateY(0);
}
.dialog-calendar-nav:disabled{
  opacity:.35;
  cursor:not-allowed;
}
.dialog-calendar-weekdays{
  display:grid;
  grid-template-columns:repeat(7, minmax(2rem, 1fr));
  gap:var(--space-inner);
  font-size:0.75rem;
  color:var(--muted);
  text-align:center;
}
.dialog-calendar-grid{
  display:grid;
  grid-template-columns:repeat(7, minmax(2rem, 1fr));
  gap:var(--space-inner);
}
.dialog-calendar-date{
  position:relative;
  display:flex;
  align-items:flex-start;
  justify-content:flex-end;
  min-height:2rem;
  padding:var(--padding-chip);
  border-radius:var(--radius-chip);
  border:0.0625rem solid rgba(58,84,120,.5);
  background:rgba(12,18,30,.85);
  color:inherit;
  font:inherit;
  text-align:right;
  cursor:pointer;
  transition:background .18s ease, border-color .18s ease, color .18s ease, transform .18s ease;
}
.dialog-calendar-date:hover,
.dialog-calendar-date:focus-visible{
  border-color:rgba(30,200,255,.6);
  background:rgba(30,200,255,.14);
  color:var(--accent);
  outline:none;
  transform:translateY(-0.0625rem);
}
.dialog-calendar-date:focus-visible{
  box-shadow:0 0 0 0.125rem rgba(30,200,255,.45);
}
.dialog-calendar-date.is-outside{
  background:rgba(10,16,26,.6);
  color:rgba(160,180,204,.7);
}
.dialog-calendar-date.is-today{
  border-color:rgba(30,200,255,.75);
  box-shadow:0 0 0 0.0625rem rgba(30,200,255,.35) inset;
}
@media (max-width: 32em) {
  .dialog-calendar-weekdays,
    .dialog-calendar-grid{
      gap:var(--space-inner);
    }
  .dialog-calendar-date{
      padding:var(--padding-chip);
      border-radius:var(--radius-chip);
      min-height:2rem;
    }
}
</style>
