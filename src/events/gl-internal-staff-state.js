// gl-internal-staff-state.js: GL リストの「内部スタッフを追加・編集」のダイアログ（GlInternalStaffDialog.vue）の状態です。
// src/events/gl-panel.js が開くときに中身を入れ、Vue が描きます。入力の確かめと保存する形づくりは、ここの関数で行う（Vue も DOM も使わない）。
import { reactive, inject } from "vue";
import { GRADE_OPTIONS } from "../lib/gl-utils.js";
import {
  ACADEMIC_CUSTOM_VALUE,
  emptyAcademicState,
  academicStateForFaculty,
  restoreAcademicState,
  collectAcademicPath
} from "./academic-path.js";
import { ensureString } from "../lib/text.js";
import { facultiesForGrade } from "../lib/gl-faculty-utils.js";

export const GL_INTERNAL_STAFF_KEY = Symbol("gl-internal-staff-actions");
export const GENDER_OPTIONS = ["男性", "女性", "その他", "回答しない"];
export { GRADE_OPTIONS, ACADEMIC_CUSTOM_VALUE };


/** 日程を日時の順に並べ、チェックの欄に出す形にします。 */
export function buildShiftOptions(schedules) {
  const toTime = (schedule) => {
    const raw = schedule?.startAt || (schedule?.date ? Date.parse(schedule.date) : 0) || 0;
    const value = typeof raw === "number" ? raw : Date.parse(raw);
    return Number.isFinite(value) ? value : 0;
  };
  return (Array.isArray(schedules) ? schedules : [])
    .filter((schedule) => ensureString(schedule?.id))
    .slice()
    .sort((a, b) => toTime(a) - toTime(b))
    .map((schedule) => ({
      id: ensureString(schedule.id),
      label: ensureString(schedule.label) || ensureString(schedule.date) || ensureString(schedule.id) || "日程",
      date: ensureString(schedule.date)
    }));
}

/** 空のフォーム。参加できる日程は、はじめは全部にチェックを付ける。 */
export function emptyInternalStaffForm(shiftOptions = []) {
  return {
    name: "",
    phonetic: "",
    email: "",
    grade: "",
    gender: "",
    faculty: "",
    academic: emptyAcademicState(),
    academicCustom: "",
    club: "",
    note: "",
    shifts: Object.fromEntries(shiftOptions.map((option) => [option.id, true]))
  };
}

/**
 * 登録済みの内部スタッフから、編集のフォームを作ります。
 * 保存されている shifts に無い日程は、__default__（無ければ参加できる）に従う。
 */
export function internalStaffFormFromApplication(application, { faculties = [], shiftOptions = [] } = {}) {
  const shifts = application?.shifts && typeof application.shifts === "object" ? application.shifts : {};
  const fallback = Object.prototype.hasOwnProperty.call(shifts, "__default__") ? Boolean(shifts.__default__) : true;
  const { state, customValue } = restoreAcademicState(faculties, application);
  return {
    name: ensureString(application?.name),
    phonetic: ensureString(application?.phonetic),
    email: ensureString(application?.email),
    grade: ensureString(application?.grade),
    gender: ensureString(application?.gender),
    faculty: ensureString(application?.faculty),
    academic: state,
    academicCustom: customValue,
    club: ensureString(application?.club),
    note: ensureString(application?.note),
    shifts: Object.fromEntries(
      shiftOptions.map((option) => [
        option.id,
        Object.prototype.hasOwnProperty.call(shifts, option.id) ? Boolean(shifts[option.id]) : fallback
      ])
    )
  };
}

/** 学部を選び直したとき（所属の欄を作り直す）。 */
export function changeFaculty(form, faculties) {
  form.academic = academicStateForFaculty(faculties, form.faculty);
  form.academicCustom = "";
}

/**
 * 学年に合う学部・研究科（学部の学年なら学部だけ、など）。
 * 選んである学部・研究科は、合わなくても残す（保存済みの内部スタッフを開いたとき、欄が空にならないように）。
 */
export function facultiesForForm(faculties, form) {
  return facultiesForGrade(faculties, form?.grade, { keep: form?.faculty });
}

/** 学年を変えたとき。選んでいた学部・研究科がその学年に合わなければ、選び直してもらう */
export function changeGrade(form, faculties) {
  const selected = ensureString(form.faculty);
  if (!selected || selected === ACADEMIC_CUSTOM_VALUE) return;
  const fits = facultiesForGrade(faculties, form.grade).some((entry) => ensureString(entry?.faculty) === selected);
  if (!fits) {
    form.faculty = "";
    changeFaculty(form, faculties);
  }
}

/**
 * フォームを確かめて、保存する形にします。足りなければ { error, focus }（focus は直す欄の名前）を返す。
 * @returns {{ data: object } | { error: string, focus: string }}
 */
export function validateInternalStaffForm(form) {
  const name = ensureString(form.name);
  if (!name) return { error: "氏名を入力してください。", focus: "name" };
  const email = ensureString(form.email);
  if (!email) return { error: "メールアドレスを入力してください。", focus: "email" };
  const faculty = ensureString(form.faculty);
  if (!faculty || faculty === ACADEMIC_CUSTOM_VALUE) return { error: "学部・研究科を選択してください。", focus: "faculty" };
  const academic = collectAcademicPath(form.academic, form.academicCustom);
  if (academic.error) {
    return { error: academic.error, focus: academic.focus === "custom" ? "academic-custom" : `academic-${academic.focus.depth}` };
  }
  return {
    data: {
      name,
      phonetic: ensureString(form.phonetic),
      email,
      grade: ensureString(form.grade),
      gender: ensureString(form.gender),
      faculty,
      department: academic.department,
      academicPath: academic.academicPath,
      club: ensureString(form.club),
      note: ensureString(form.note),
      // 保存したあとに日程が増えたら、参加できる（__default__）として扱う
      shifts: { __default__: true, ...form.shifts }
    }
  };
}

export const glInternalStaffState = reactive({
  /** "create" か "edit" */
  mode: "create",
  editingId: "",
  form: emptyInternalStaffForm(),
  faculties: [],
  shiftOptions: [],
  error: "",
  busy: false
});

/** @returns {{ submit: Function, remove: Function, close: Function, changeFaculty: Function, selectAcademic: Function }} */
export function useGlInternalStaffActions() {
  return inject(GL_INTERNAL_STAFF_KEY);
}
