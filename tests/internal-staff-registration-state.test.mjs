import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildInternalStaffRegistration,
  prepareInternalStaffRegistration,
  internalStaffRegistrationState
} from "../src/events/internal-staff-registration-state.js";
import { emptyInternalStaffForm } from "../src/events/gl-internal-staff-state.js";
import { academicStateForFaculty, selectAcademicLevel } from "../src/events/academic-path.js";

const faculties = [
  {
    faculty: "人文社会科学部",
    unitTree: { label: "学科", options: [{ value: "文化創生課程", label: "文化創生課程" }] }
  },
  { faculty: "医学部", fallbackLabel: "学科" }
];

const filledForm = (extra = {}) => {
  const form = { ...emptyInternalStaffForm(), name: " 山田 太郎 ", email: "taro@example.com", faculty: "人文社会科学部", ...extra };
  form.academic = selectAcademicLevel(academicStateForFaculty(faculties, form.faculty), 0, "文化創生課程");
  return form;
};

test("内部スタッフ登録：イベントが1つだけなら選んでおき、名前とメールはログインした人から入れる", () => {
  prepareInternalStaffRegistration({ events: [{ id: "evt", name: "確認用" }], user: { displayName: "山田", email: "a@example.com" } });
  assert.equal(internalStaffRegistrationState.eventId, "evt");
  assert.equal(internalStaffRegistrationState.form.name, "山田");
  assert.equal(internalStaffRegistrationState.form.email, "a@example.com");
  prepareInternalStaffRegistration({ events: [{ id: "a", name: "A" }, { id: "b", name: "B" }] });
  assert.equal(internalStaffRegistrationState.eventId, "");
  assert.equal(internalStaffRegistrationState.form.name, "");
});

test("内部スタッフ登録：足りない所を、前と同じ順・同じ文で知らせる", () => {
  assert.deepEqual(buildInternalStaffRegistration({ eventId: "", form: filledForm() }), { error: "イベントを選択してください。", focus: "event-select" });
  assert.deepEqual(buildInternalStaffRegistration({ eventId: "evt", form: filledForm({ name: "" }) }), { error: "氏名を入力してください。", focus: "name" });
  assert.deepEqual(buildInternalStaffRegistration({ eventId: "evt", form: filledForm({ email: "" }) }), { error: "メールアドレスを入力してください。", focus: "email" });
  assert.deepEqual(buildInternalStaffRegistration({ eventId: "evt", form: filledForm({ email: "taro@" }) }), { error: "有効なメールアドレスを入力してください。", focus: "email" });
  const noFaculty = { ...emptyInternalStaffForm(), name: "山田", email: "taro@example.com" };
  assert.deepEqual(buildInternalStaffRegistration({ eventId: "evt", form: noFaculty }), { error: "学部・研究科を選択してください。", focus: "faculty" });
  const noDepartment = { ...noFaculty, faculty: "医学部", academic: academicStateForFaculty(faculties, "医学部") };
  assert.deepEqual(buildInternalStaffRegistration({ eventId: "evt", form: noDepartment }), { error: "学科を入力してください。", focus: "academic-custom" });
});

test("内部スタッフ登録：保存する形。空の項目は入れず、参加できる日程は全部にする", () => {
  const result = buildInternalStaffRegistration({ eventId: "evt", form: filledForm({ grade: "2年" }) });
  assert.deepEqual(result, {
    eventId: "evt",
    data: {
      name: "山田 太郎",
      email: "taro@example.com",
      grade: "2年",
      faculty: "人文社会科学部",
      department: "文化創生課程",
      academicPath: [{ label: "学科", value: "文化創生課程", display: "文化創生課程", isCustom: false }],
      shifts: { __default__: true },
      sourceType: "internal",
      eventId: "evt",
      slug: "evt"
    }
  });
});
