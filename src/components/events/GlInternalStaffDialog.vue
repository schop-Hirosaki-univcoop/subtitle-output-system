<!-- GlInternalStaffDialog.vue: GL リストの「内部スタッフを追加・編集」のダイアログ。開閉と保存は src/events/gl-panel.js -->
<template>
  <BaseDialog id="gl-internal-staff-dialog" managed labelledby="gl-internal-staff-dialog-title" @dismiss="actions.close()">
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
            <select id="gl-internal-grade" v-model="form.grade" class="input" @change="changeGrade(state.form, state.faculties)">
              <option value="" disabled>学年を選択してください</option>
              <option v-for="grade in GRADE_OPTIONS" :key="grade" :value="grade">{{ grade }}</option>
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
            <span class="gl-input__label">学部・研究科</span>
            <select id="gl-internal-faculty" v-model="form.faculty" class="input" required @change="actions.changeFaculty()">
              <option value="" disabled>学部・研究科を選択してください</option>
              <option v-for="entry in visibleFaculties" :key="entry.faculty" :value="entry.faculty">{{ entry.faculty }}</option>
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
        <button class="btn btn-ghost" type="button" @click="actions.close()">キャンセル</button>
        <button class="btn btn-primary" type="submit" :disabled="state.busy">{{ isEdit ? '更新' : '追加' }}</button>
      </div>
    </form>
  </BaseDialog>
</template>

<script setup>
import BaseDialog from "../BaseDialog.vue";
import { computed } from 'vue';
import {
  glInternalStaffState as state,
  useGlInternalStaffActions,
  GRADE_OPTIONS,
  GENDER_OPTIONS,
  ACADEMIC_CUSTOM_VALUE,
  facultiesForForm,
  changeGrade
} from '../../events/gl-internal-staff-state.js';

const actions = useGlInternalStaffActions();
const form = computed(() => state.form);
const isEdit = computed(() => state.mode === 'edit');
/** 学年に合う学部・研究科 */
const visibleFaculties = computed(() => facultiesForForm(state.faculties, state.form));
</script>

<style scoped>
.modal-footer__start{margin-right:auto;}
.gl-internal-grid{display:grid;grid-template-columns:repeat(auto-fit, minmax(8rem, 1fr));gap:var(--space-item);}
.gl-input{display:flex;flex-direction:column;gap:var(--space-related);}
.gl-input--full{grid-column:1/-1;}
.gl-internal-shifts{border:0.0625rem solid rgba(120, 160, 200, .28);border-radius:var(--radius-control);padding:var(--padding-control);display:flex;flex-direction:column;gap:var(--space-related);background:rgba(12, 30, 50, .55);}
.gl-internal-shifts__title{margin:0;font-size:0.75rem;font-weight:700;color:#dbe8ff;}
.gl-internal-shifts__note{margin:0;color:rgba(200, 225, 255, .7);font-size:0.75rem;}
.gl-internal-shifts__list{display:grid;grid-template-columns:repeat(auto-fit, minmax(8rem, 1fr));gap:var(--space-related);}
.gl-internal-shifts__item{display:flex;align-items:flex-start;gap:var(--space-related);border:0.0625rem solid rgba(120, 160, 200, .2);border-radius:var(--radius-control);padding:var(--padding-control);background:rgba(10, 26, 42, .65);color:#e5f0ff;}
.gl-internal-shifts__label{font-size:0.75rem;color:rgba(220, 234, 255, .9);}
.gl-internal-shifts__meta{font-size:0.75rem;color:rgba(200, 220, 245, .7);}
.gl-internal-shifts__empty{margin:0;color:rgba(200, 220, 245, .8);}
</style>
