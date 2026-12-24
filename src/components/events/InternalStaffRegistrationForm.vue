<!-- InternalStaffRegistrationForm.vue: 初めてログインした人の「内部スタッフ登録」のダイアログの中身
     （AppDialogs.vue の #flow-internal-staff-registration-dialog の中に置く）。開くのと保存は src/events/internal-staff-registration.js -->
<template>
  <div class="modal-header">
    <h2 id="flow-internal-staff-registration-dialog-title">内部スタッフ登録</h2>
  </div>
  <div class="modal-body">
    <p class="modal-helper">GLリスト管理パネルの内部スタッフとして登録されていません。登録を完了してください。</p>
    <form id="flow-internal-staff-registration-form" novalidate @submit.prevent="actions.submit()">
      <div class="modal-field">
        <label for="flow-internal-staff-event-select">イベント <span class="required">必須</span></label>
        <select id="flow-internal-staff-event-select" v-model="state.eventId" name="event" class="input" required data-autofocus>
          <option value="">イベントを選択してください</option>
          <option v-if="!state.events.length" value="" disabled>登録可能なイベントがありません</option>
          <option v-for="event in state.events" :key="event.id" :value="event.id">{{ event.name }}</option>
        </select>
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-name">氏名 <span class="required">必須</span></label>
        <input id="flow-internal-staff-name" v-model="form.name" name="name" type="text" class="input" required>
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-email">メールアドレス <span class="required">必須</span></label>
        <input id="flow-internal-staff-email" v-model="form.email" name="email" type="email" class="input" required>
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-phonetic">フリガナ</label>
        <input id="flow-internal-staff-phonetic" v-model="form.phonetic" name="phonetic" type="text" class="input">
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-grade">学年</label>
        <select id="flow-internal-staff-grade" v-model="form.grade" name="grade" class="input" @change="changeGrade(state.form, state.faculties)">
          <option value="" disabled>学年を選択してください</option>
          <option v-for="grade in GRADE_OPTIONS" :key="grade" :value="grade">{{ grade }}</option>
        </select>
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-gender">性別</label>
        <select id="flow-internal-staff-gender" v-model="form.gender" name="gender" class="input">
          <option value="" disabled>性別を選択してください</option>
          <option v-for="gender in GENDER_OPTIONS" :key="gender" :value="gender">{{ gender }}</option>
        </select>
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-faculty">学部・研究科 <span class="required">必須</span></label>
        <select
          id="flow-internal-staff-faculty"
          v-model="form.faculty"
          name="faculty"
          class="input"
          required
          @change="changeFaculty(form, state.faculties)"
        >
          <option value="" disabled>学部・研究科を選択してください</option>
          <option v-for="entry in visibleFaculties" :key="entry.faculty" :value="entry.faculty">{{ entry.faculty }}</option>
          <option :value="ACADEMIC_CUSTOM_VALUE">その他</option>
        </select>
      </div>
      <div class="modal-field">
        <span class="modal-label">学部以下の所属</span>
        <div class="gl-internal-academic-fields">
          <div v-for="(level, depth) in form.academic.levels" :key="`${depth}-${level.label}`" class="gl-academic-field">
            <label class="gl-academic-label" :for="`flow-internal-staff-academic-${depth}`">{{ level.label }}</label>
            <select
              :id="`flow-internal-staff-academic-${depth}`"
              class="input gl-academic-select"
              :value="form.academic.selections[depth] || ''"
              @change="selectAcademic(depth, $event.target.value)"
            >
              <option value="" disabled>{{ level.placeholder }}</option>
              <option v-for="option in level.options" :key="option.value" :value="option.value">{{ option.label }}</option>
              <option v-if="level.allowCustom" :value="ACADEMIC_CUSTOM_VALUE">その他</option>
            </select>
          </div>
        </div>
        <div v-if="form.academic.customVisible" class="gl-academic-custom">
          <label for="flow-internal-staff-academic-custom" class="gl-input__label">{{ form.academic.customLabel }}（その他入力）</label>
          <input
            id="flow-internal-staff-academic-custom"
            v-model="form.academicCustom"
            class="input"
            type="text"
            autocomplete="off"
            :placeholder="`${form.academic.customLabel}名を入力してください`"
            required
          >
        </div>
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-club">サークル / 所属</label>
        <input id="flow-internal-staff-club" v-model="form.club" name="club" type="text" class="input">
      </div>
      <div class="modal-field">
        <label for="flow-internal-staff-note">備考</label>
        <textarea id="flow-internal-staff-note" v-model="form.note" name="note" class="input" rows="3"></textarea>
      </div>
      <p v-if="state.error" id="flow-internal-staff-registration-error" class="form-error" role="alert">{{ state.error }}</p>
    </form>
  </div>
  <div class="modal-footer">
    <button
      id="flow-internal-staff-registration-submit-button"
      type="submit"
      form="flow-internal-staff-registration-form"
      class="btn btn-primary"
      :class="{ 'is-busy': state.busy }"
      :disabled="state.busy"
    >登録する</button>
  </div>
</template>

<script setup>
import { computed } from "vue";
import {
  useInternalStaffRegistrationActions,
  internalStaffRegistrationState as state
} from "../../events/internal-staff-registration-state.js";
import {
  GRADE_OPTIONS,
  GENDER_OPTIONS,
  ACADEMIC_CUSTOM_VALUE,
  changeFaculty,
  changeGrade,
  facultiesForForm
} from "../../events/gl-internal-staff-state.js";
import { selectAcademicLevel } from "../../events/academic-path.js";

const actions = useInternalStaffRegistrationActions();
const form = computed(() => state.form);
/** 学年に合う学部・研究科 */
const visibleFaculties = computed(() => facultiesForForm(state.faculties, state.form));

/** 所属の段で選んだとき（その段より下を作り直す） */
function selectAcademic(depth, value) {
  state.form.academic = selectAcademicLevel(state.form.academic, depth, value);
  if (!state.form.academic.customVisible) {
    state.form.academicCustom = "";
  }
}
</script>
