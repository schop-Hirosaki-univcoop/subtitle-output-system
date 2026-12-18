<!-- GlInternalStaffDialog.vue: GL リストの「内部スタッフを追加・編集」のダイアログ。開閉は EventAdminApp の openDialog・closeDialog で行う -->
<template>
  <div
    id="gl-internal-staff-dialog"
    ref="dialog"
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby="gl-internal-staff-dialog-title"
    hidden
  >
    <div class="modal-backdrop" data-dialog-dismiss="true"></div>
    <div class="modal-panel">
      <form class="modal-form" novalidate @submit.prevent="actions.submit()">
        <div class="modal-header">
          <h2 id="gl-internal-staff-dialog-title">{{ isEdit ? '内部スタッフを編集' : '内部スタッフを追加' }}</h2>
        </div>
        <div class="modal-body">
          <div class="gl-internal-grid">
            <label class="gl-input" for="gl-internal-name">
              <span class="gl-input__label">氏名</span>
              <input id="gl-internal-name" v-model="form.name" class="input" type="text" required placeholder="例: 山田 太郎" data-autofocus>
            </label>
            <label class="gl-input" for="gl-internal-phonetic">
              <span class="gl-input__label">氏名 (フリガナ)</span>
              <input id="gl-internal-phonetic" v-model="form.phonetic" class="input" type="text" placeholder="例: ヤマダ タロウ">
            </label>
            <label class="gl-input" for="gl-internal-email">
              <span class="gl-input__label">メールアドレス</span>
              <input id="gl-internal-email" v-model="form.email" class="input" type="email" required placeholder="example@example.com">
            </label>
            <label class="gl-input" for="gl-internal-grade">
              <span class="gl-input__label">学年</span>
              <select id="gl-internal-grade" v-model="form.grade" class="input">
                <option value="" disabled>学年を選択してください</option>
                <option v-for="grade in INTERNAL_GRADE_OPTIONS" :key="grade" :value="grade">{{ grade }}</option>
              </select>
            </label>
            <label class="gl-input" for="gl-internal-gender">
              <span class="gl-input__label">性別</span>
              <select id="gl-internal-gender" v-model="form.gender" class="input">
                <option value="" disabled>性別を選択してください</option>
                <option v-for="gender in GENDER_OPTIONS" :key="gender" :value="gender">{{ gender }}</option>
              </select>
            </label>
            <label class="gl-input" for="gl-internal-faculty">
              <span class="gl-input__label">学部</span>
              <select id="gl-internal-faculty" v-model="form.faculty" class="input" required @change="actions.changeFaculty()">
                <option value="" disabled>学部を選択してください</option>
                <option v-for="entry in state.faculties" :key="entry.faculty" :value="entry.faculty">{{ entry.faculty }}</option>
                <option :value="ACADEMIC_CUSTOM_VALUE">その他</option>
              </select>
            </label>
            <div v-if="form.academic.levels.length || form.academic.customVisible" class="gl-input gl-input--full">
              <span class="gl-input__label">学部以下の所属</span>
              <div class="gl-internal-academic-fields">
                <label
                  v-for="(level, depth) in form.academic.levels"
                  :key="`${depth}-${level.label}`"
                  class="gl-academic-field"
                  :for="`gl-internal-academic-${depth}`"
                >
                  <span class="gl-academic-label">{{ level.label }}</span>
                  <select
                    :id="`gl-internal-academic-${depth}`"
                    class="input gl-academic-select"
                    :value="form.academic.selections[depth] || ''"
                    @change="actions.selectAcademic(depth, $event.target.value)"
                  >
                    <option value="" disabled>{{ level.placeholder }}</option>
                    <option v-for="option in level.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                    <option v-if="level.allowCustom" :value="ACADEMIC_CUSTOM_VALUE">その他</option>
                  </select>
                </label>
              </div>
              <label v-if="form.academic.customVisible" class="gl-academic-custom" for="gl-internal-academic-custom">
                <span class="gl-input__label">{{ form.academic.customLabel }}（その他入力）</span>
                <input
                  id="gl-internal-academic-custom"
                  v-model="form.academicCustom"
                  class="input"
                  type="text"
                  autocomplete="off"
                  :placeholder="`${form.academic.customLabel}名を入力してください`"
                  required
                >
              </label>
            </div>
            <label class="gl-input" for="gl-internal-club">
              <span class="gl-input__label">サークル / 所属</span>
              <input id="gl-internal-club" v-model="form.club" class="input" type="text">
            </label>
            <label class="gl-input gl-input--full" for="gl-internal-note">
              <span class="gl-input__label">備考</span>
              <textarea id="gl-internal-note" v-model="form.note" class="input" rows="2"></textarea>
            </label>
          </div>
          <fieldset class="gl-internal-shifts">
            <legend class="gl-internal-shifts__title">参加可能日程</legend>
            <p class="gl-internal-shifts__note">出られない日程はチェックを外してください。</p>
            <p v-if="!state.shiftOptions.length" class="gl-internal-shifts__empty">日程がまだありません。日程の管理で日程を追加してください。</p>
            <div v-else class="gl-internal-shifts__list">
              <label v-for="option in state.shiftOptions" :key="option.id" class="gl-internal-shifts__item">
                <input v-model="form.shifts[option.id]" class="gl-internal-shifts__checkbox" type="checkbox">
                <span class="gl-internal-shifts__label">
                  {{ option.label }}
                  <span v-if="option.date" class="gl-internal-shifts__meta">{{ option.date }}</span>
                </span>
              </label>
            </div>
          </fieldset>
          <p class="form-error" role="alert" :hidden="!state.error">{{ state.error }}</p>
        </div>
        <div class="modal-footer">
          <button v-if="isEdit" class="btn btn-danger btn-sm modal-footer__start" type="button" :disabled="state.busy" @click="actions.remove()">削除</button>
          <button class="btn btn-ghost" type="button" data-dialog-dismiss="true">キャンセル</button>
          <button class="btn btn-primary" type="submit" :disabled="state.busy">{{ isEdit ? '更新' : '追加' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import {
  glInternalStaffState as state,
  useGlInternalStaffActions,
  INTERNAL_GRADE_OPTIONS,
  GENDER_OPTIONS,
  ACADEMIC_CUSTOM_VALUE
} from '../../events/gl-internal-staff-state.js';

const actions = useGlInternalStaffActions();
const dialog = ref(null);
const form = computed(() => state.form);
const isEdit = computed(() => state.mode === 'edit');

onMounted(() => {
  if (dialog.value) actions.registerDialog(dialog.value);
});
</script>
