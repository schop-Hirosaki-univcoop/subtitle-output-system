import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ACADEMIC_CUSTOM_VALUE,
  academicStateForFaculty,
  selectAcademicLevel,
  restoreAcademicState,
  collectAcademicPath
} from "../src/events/academic-path.js";
import {
  buildShiftOptions,
  emptyInternalStaffForm,
  internalStaffFormFromApplication,
  validateInternalStaffForm,
  changeFaculty,
  changeGrade,
  facultiesForForm
} from "../src/events/gl-internal-staff-state.js";

const faculties = [
  {
    faculty: "理工学部",
    unitTree: {
      label: "学科",
      options: [
        { value: "数物", label: "数物科学科", children: { label: "コース", options: [{ value: "数学", label: "数学コース" }] } },
        { value: "電子", label: "電子情報工学科" }
      ]
    }
  },
  { faculty: "人文社会科学部", fallbackLabel: "課程" }
];

test("所属：学部に階層があれば1段目を出し、選んだものに下の段があれば足す", () => {
  let state = academicStateForFaculty(faculties, "理工学部");
  assert.deepEqual(state.levels.map((level) => level.label), ["学科"]);
  state = selectAcademicLevel(state, 0, "数物");
  assert.deepEqual(state.levels.map((level) => level.label), ["学科", "コース"]);
  state = selectAcademicLevel(state, 0, "電子");
  assert.deepEqual(state.levels.map((level) => level.label), ["学科"], "選び直すと下の段は消える");
});

test("所属：階層の無い学部と「その他」は自由入力にする", () => {
  const free = academicStateForFaculty(faculties, "人文社会科学部");
  assert.equal(free.customVisible, true);
  assert.equal(free.customLabel, "課程");
  const custom = selectAcademicLevel(academicStateForFaculty(faculties, "理工学部"), 0, ACADEMIC_CUSTOM_VALUE);
  assert.equal(custom.customVisible, true);
  assert.equal(custom.customLabel, "学科");
});

test("所属：保存する形にする。足りなければ、どこを直すかを返す", () => {
  let state = academicStateForFaculty(faculties, "理工学部");
  assert.deepEqual(collectAcademicPath(state, "").focus, { depth: 0 });
  state = selectAcademicLevel(state, 0, "数物");
  assert.deepEqual(collectAcademicPath(state, "").focus, { depth: 1 });
  state = selectAcademicLevel(state, 1, "数学");
  const done = collectAcademicPath(state, "");
  assert.equal(done.department, "数学");
  assert.deepEqual(done.academicPath.map((segment) => segment.display), ["数物科学科", "数学コース"]);
  const free = collectAcademicPath(academicStateForFaculty(faculties, "人文社会科学部"), " 文化創生課程 ");
  assert.equal(free.department, "文化創生課程");
  assert.equal(collectAcademicPath(academicStateForFaculty(faculties, "人文社会科学部"), "").focus, "custom");
});

test("所属：保存されている所属から、欄を作り直す（その他・古い形の department も）", () => {
  const restored = restoreAcademicState(faculties, {
    faculty: "理工学部",
    academicPath: [{ value: "数物" }, { value: "数学" }]
  });
  assert.deepEqual(restored.state.selections, ["数物", "数学"]);
  const custom = restoreAcademicState(faculties, {
    faculty: "理工学部",
    academicPath: [{ value: "新学科", isCustom: true }]
  });
  assert.equal(custom.state.selections[0], ACADEMIC_CUSTOM_VALUE);
  assert.equal(custom.customValue, "新学科");
  const legacy = restoreAcademicState(faculties, { faculty: "理工学部", department: "旧学科" });
  assert.equal(legacy.customValue, "旧学科");
  const free = restoreAcademicState(faculties, {
    faculty: "人文社会科学部",
    academicPath: [{ label: "課程", value: "文化創生課程", isCustom: true }]
  });
  assert.equal(free.state.customVisible, true);
  assert.equal(free.customValue, "文化創生課程", "階層の無い学部の自由入力も戻す");
});

test("フォーム：日程は日時の順。新しく作るときは全部にチェック、編集では保存された参加可否を使う", () => {
  const shiftOptions = buildShiftOptions([
    { id: "s2", label: "2日目", startAt: "2026-12-20T10:00:00+09:00" },
    { id: "s1", label: "1日目", startAt: "2026-12-19T10:00:00+09:00" }
  ]);
  assert.deepEqual(shiftOptions.map((option) => option.id), ["s1", "s2"]);
  assert.deepEqual(emptyInternalStaffForm(shiftOptions).shifts, { s1: true, s2: true });
  const form = internalStaffFormFromApplication(
    { name: "内部", faculty: "理工学部", shifts: { __default__: false, s1: true } },
    { faculties, shiftOptions }
  );
  assert.deepEqual(form.shifts, { s1: true, s2: false });
});

test("フォーム：足りない項目を順に知らせ、そろえば保存する形にする", () => {
  const form = emptyInternalStaffForm([{ id: "s1" }]);
  assert.equal(validateInternalStaffForm(form).focus, "name");
  form.name = "山田 太郎";
  assert.equal(validateInternalStaffForm(form).focus, "email");
  form.email = "staff@example.com";
  assert.equal(validateInternalStaffForm(form).focus, "faculty");
  form.faculty = "人文社会科学部";
  changeFaculty(form, faculties);
  assert.equal(validateInternalStaffForm(form).focus, "academic-custom");
  form.academicCustom = "文化創生課程";
  form.shifts.s1 = false;
  const { data } = validateInternalStaffForm(form);
  assert.equal(data.department, "文化創生課程");
  assert.deepEqual(data.shifts, { __default__: true, s1: false });
});

test("学年：学年に合う学部・研究科だけを出し、合わなくなったら選び直してもらう", () => {
  const list = [...faculties, { faculty: "理工学研究科", kind: "master", fallbackLabel: "専攻" }];
  const form = emptyInternalStaffForm();
  form.grade = "修士1年";
  assert.deepEqual(facultiesForForm(list, form).map((entry) => entry.faculty), ["理工学研究科"]);
  form.faculty = "理工学研究科";
  changeFaculty(form, list);
  // 学部の学年に変えると、研究科は合わないので外す
  form.grade = "2年";
  changeGrade(form, list);
  assert.equal(form.faculty, "");
  assert.deepEqual(form.academic.levels, []);
  // 合っていれば、そのまま
  form.faculty = "理工学部";
  form.grade = "3年";
  changeGrade(form, list);
  assert.equal(form.faculty, "理工学部");
});
