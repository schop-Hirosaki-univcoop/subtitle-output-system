import { test } from "node:test";
import assert from "node:assert/strict";

import { toDraft, fromDraft, draftFaculty, draftLevel, draftOption, suggestNextLabel, FACULTY_LEVEL_SUGGESTIONS } from "../src/events/faculty-draft.js";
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
  assert.deepEqual(fromDraft([emptyChild]).errors, ["「医学部」の専攻の選択肢を追加するか、この段を削除してください。"]);
});

test("学部・学科：最上位の階層名（自由入力の欄の名前）は、1段目の名前と同じにする", () => {
  // 選択肢の無いカードは、保存されている最上位の階層名を1段目の名前にする
  const free = draftFaculty({ faculty: "人文社会科学部", fallbackLabel: "課程", departmentLabel: "課程" });
  assert.equal(free.root.label, "課程");
  assert.deepEqual(fromDraft([free]).faculties[0], { faculty: "人文社会科学部", kind: "undergraduate", fallbackLabel: "課程", departmentLabel: "課程", unitTree: null });
  // 1段目の名前を変えると、最上位の階層名も変わる
  const tree = draftFaculty({ faculty: "理工学部", fallbackLabel: "学科", unitTree: { label: "学科", options: [{ label: "数物科学科" }] } });
  tree.root.label = "課程";
  const saved = fromDraft([tree]).faculties[0];
  assert.equal(saved.fallbackLabel, "課程");
  assert.equal(saved.unitTree.label, "課程");
});

test("学部・学科：下位階層のおすすめのラベル", () => {
  assert.deepEqual(FACULTY_LEVEL_SUGGESTIONS, ["学科", "課程", "専攻", "コース", "プログラム", "領域"]);
  assert.equal(suggestNextLabel(""), "学科");
  assert.equal(suggestNextLabel("学科"), "コース");
  assert.equal(suggestNextLabel("課程"), "コース");
  assert.equal(suggestNextLabel("専攻"), "コース");
  assert.equal(suggestNextLabel("コース"), "プログラム");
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

test("学部・学科：同じ名前のカードや、同じ段の同じ名前の選択肢は保存しない（名前で探すので、どちらか分からなくなる）", () => {
  const master = draftFaculty({ faculty: "理工学研究科", kind: "master" });
  const doctoral = draftFaculty({ faculty: "理工学研究科", kind: "doctoral" });
  assert.deepEqual(fromDraft([master, doctoral]).errors, [
    "「理工学研究科」という名前のカードが2つ以上あります。修士と博士で分けるときは「（博士前期）」「（博士後期）」のように名前を分けてください。"
  ]);
  doctoral.name = "理工学研究科（博士後期）";
  assert.deepEqual(fromDraft([master, doctoral]).errors, []);

  const faculty = draftFaculty({ faculty: "理工学部", unitTree: { label: "学科", options: [{ label: "数物科学科" }, { label: "数物科学科" }] } });
  assert.deepEqual(fromDraft([faculty]).errors, ["「理工学部」の学科に「数物科学科」が2つ以上あります。名前を分けるか、1つにしてください。"]);
  // 別の親の下なら、同じ名前の選択肢（「未割当」など）があってよい
  const courses = { label: "コース", options: [{ label: "Aコース" }, { label: "未割当" }] };
  const ok = draftFaculty({ faculty: "人文社会科学部", unitTree: { label: "課程", options: [{ label: "文化創生課程", children: courses }, { label: "社会経営課程", children: courses }] } });
  assert.deepEqual(fromDraft([ok]).errors, []);
});
