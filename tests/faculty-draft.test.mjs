import { test } from "node:test";
import assert from "node:assert/strict";

import { toDraft, fromDraft, draftFaculty, draftLevel, draftOption, editFallback, syncFallbackFromRoot, suggestNextLabel, FACULTY_LEVEL_SUGGESTIONS } from "../src/events/faculty-draft.js";
import { normalizeFacultyList } from "../src/lib/gl-faculty-utils.js";

const saved = normalizeFacultyList([
  {
    faculty: "理工学部",
    fallbackLabel: "学科",
    departmentLabel: "学科",
    unitTree: {
      label: "学科",
      allowCustom: false,
      options: [
        { label: "数物科学科", value: "数物科学科", children: { label: "コース", options: [{ label: "数学コース", value: "数学コース" }] } },
        { label: "物質創成化学科", value: "物質創成化学科" }
      ]
    }
  },
  { faculty: "人文社会科学部", fallbackLabel: "課程" }
]);

test("学部・学科：保存した形 → 下書き → 保存する形で、元に戻る", () => {
  const { faculties, errors } = fromDraft(toDraft(saved));
  assert.deepEqual(errors, []);
  assert.deepEqual(normalizeFacultyList(faculties), saved);
});

test("学部・学科：選択肢の無い学部は、最上位の階層名の自由入力欄（unitTree は null）", () => {
  const { faculties } = fromDraft(toDraft(saved));
  assert.equal(faculties[1].unitTree, null);
  assert.equal(faculties[1].fallbackLabel, "課程");
});

test("学部・学科：足りない所は、上から順に知らせる", () => {
  const empty = draftFaculty();
  assert.deepEqual(fromDraft([empty]).errors, ["カード1の学部・研究科名を入力してください。"]);

  const blankOption = draftFaculty({ faculty: "教育学部" });
  blankOption.root.options.push(draftOption());
  assert.deepEqual(fromDraft([blankOption]).errors, [
    "「教育学部」の学科の選択肢名を入力してください。",
    "「教育学部」の学科の選択肢を入力してください。"
  ]);

  const emptyChild = draftFaculty({ faculty: "医学部" });
  const option = draftOption({ label: "医学科" });
  option.child = draftLevel({ label: "専攻" });
  emptyChild.root.options.push(option);
  assert.deepEqual(fromDraft([emptyChild]).errors, ["「医学部」の専攻の選択肢を追加するか、階層を削除してください。"]);
});

test("学部・学科：最上位の階層名は、書き換えていなければ階層ラベルに合わせる", () => {
  const faculty = draftFaculty({ faculty: "農学生命科学部" });
  assert.equal(faculty.fallback, "学科");
  faculty.root.label = "課程";
  syncFallbackFromRoot(faculty);
  assert.equal(faculty.fallback, "課程");

  editFallback(faculty, "コース");
  assert.equal(faculty.fallbackEdited, true);
  faculty.root.label = "学科";
  syncFallbackFromRoot(faculty);
  assert.equal(faculty.fallback, "コース");

  editFallback(faculty, "");
  assert.equal(faculty.fallbackEdited, false);
  assert.equal(faculty.fallback, "学科");
});

test("学部・学科：保存時に階層ラベルと違う最上位の階層名は、書き換えたものとして読む", () => {
  const faculty = draftFaculty({ faculty: "人文社会科学部", fallbackLabel: "課程", unitTree: { label: "学科", options: [{ label: "文化創生課程" }] } });
  assert.equal(faculty.fallbackEdited, true);
  assert.equal(faculty.fallback, "課程");
  assert.equal(draftFaculty({ faculty: "人文社会科学部", fallbackLabel: "課程", departmentLabel: "課程" }).fallbackEdited, false);
});

test("学部・学科：下位階層のおすすめのラベル", () => {
  assert.deepEqual(FACULTY_LEVEL_SUGGESTIONS, ["学科", "課程", "専攻", "コース", "プログラム", "領域"]);
  assert.equal(suggestNextLabel(""), "学科");
  assert.equal(suggestNextLabel("学科"), "課程");
  assert.equal(suggestNextLabel("領域"), "領域");
  assert.equal(suggestNextLabel("数物科学科"), "専攻");
  assert.equal(suggestNextLabel("教員養成課程"), "専攻");
  assert.equal(suggestNextLabel("系"), "系");
});

test("学部・学科：種別（学部・大学院（修士）・大学院（博士））を下書きにし、保存する形に戻す", () => {
  const graduate = draftFaculty({ faculty: "理工学研究科", kind: "master" });
  assert.equal(graduate.kind, "master");
  // 種別の無い（前に保存した）ものは学部
  assert.equal(draftFaculty({ faculty: "教育学部" }).kind, "undergraduate");
  graduate.kind = "doctoral";
  assert.equal(fromDraft([graduate]).faculties[0].kind, "doctoral");
});
