import { test } from "node:test";
import assert from "node:assert/strict";

import { validateQuestionForm, buildAcademicPath, validateGlApplication } from "../src/lib/form-validation.js";
import { GENRE_OPTIONS, MAX_QUESTION_LENGTH } from "../src/lib/question-form-constants.js";
import { CUSTOM_OPTION_VALUE } from "../src/lib/gl-form-utils.js";

test("質問フォーム：空の項目は上から順にまちがいになる", () => {
  const { errors } = validateQuestionForm({ radioName: " ", question: "\n", genre: "" });
  assert.deepEqual(Object.keys(errors), ["radioName", "question", "genre"]);
});

test("質問フォーム：整えた値を返す。長すぎる質問・無いジャンルはまちがい", () => {
  const ok = validateQuestionForm({ radioName: "  りんご ", question: "  質問\r\nです  ", genre: GENRE_OPTIONS[0] });
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.values.question, "質問\nです");
  assert.equal(ok.values.questionLength, 5);
  const ng = validateQuestionForm({ radioName: "a", question: "あ".repeat(MAX_QUESTION_LENGTH + 1), genre: "無い" });
  assert.deepEqual(Object.keys(ng.errors), ["question", "genre"]);
});

test("GL 応募：所属の並び。「その他」は書いた所属を入れる", () => {
  const levels = [
    { label: "学科", options: [{ value: "a", label: "A学科" }] },
    { label: "コース", options: [] }
  ];
  const { path, requiresCustom, customLabel } = buildAcademicPath({
    levels,
    selections: ["a", CUSTOM_OPTION_VALUE],
    customValue: "自由",
    customVisible: true,
    customLabel: "所属"
  });
  assert.deepEqual(path, [
    { label: "学科", value: "a", displayLabel: "A学科", isCustom: false },
    { label: "コース", value: "自由", isCustom: true }
  ]);
  assert.equal(requiresCustom, true);
  assert.equal(customLabel, "コース");
  const none = buildAcademicPath({ levels: [], selections: [], customValue: "x", customVisible: true, customLabel: "学部" });
  assert.deepEqual(none.path, [{ label: "学部", value: "x", isCustom: true }]);
});

const glInput = (extra = {}) => ({
  name: "弘前",
  phonetic: "ヒロサキ",
  email: "a@example.com",
  grade: "1年",
  gender: "回答しない",
  faculty: "人文",
  levels: [],
  selections: [],
  academic: { requiresCustom: false, customLabel: "" },
  customValue: "",
  customLabel: "所属",
  hasSchedules: true,
  shifts: { d1: true },
  privacyConsent: true,
  ...extra
});

test("GL 応募：すべて入っていればまちがいは無い", () => {
  assert.deepEqual(validateGlApplication(glInput()), {});
});

test("GL 応募：まちがいは画面の上から順。メールの形も確かめる", () => {
  const errors = validateGlApplication(
    glInput({
      name: "",
      email: "a@b@c",
      faculty: CUSTOM_OPTION_VALUE,
      levels: [{ label: "学科" }],
      selections: [""],
      academic: { requiresCustom: true, customLabel: "コース" },
      customValue: " ",
      shifts: { d1: false },
      privacyConsent: false
    })
  );
  assert.deepEqual(Object.keys(errors), ["name", "email", "faculty", "academic-0", "academic-custom", "shifts", "privacy-consent"]);
  assert.equal(errors["academic-0"], "学科を選択してください。");
  assert.equal(errors["academic-custom"], "コースを入力してください。");
  assert.equal(validateGlApplication(glInput({ hasSchedules: false, shifts: {} })).shifts, undefined);
});
