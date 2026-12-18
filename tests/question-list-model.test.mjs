import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isPickUpQuestion,
  isViewingAllGenres,
  buildSelectedRowData,
  resolveDisplayScheduleKey,
  filterQuestionList,
  normalizeLiveReference,
  isLiveQuestion
} from "../scripts/operator/question-list-model.js";

const q = (overrides = {}) => ({
  UID: "u1",
  "ラジオネーム": "たろう",
  "質問・お悩み": "質問です",
  "ジャンル": "学び",
  "日程": "ev::s1",
  __ts: 1,
  ...overrides
});

test("isPickUpQuestion: questions/pickup から読み込んだ印（ピックアップ）だけで判定する", () => {
  assert.equal(isPickUpQuestion({ "ピックアップ": true }), true);
  assert.equal(isPickUpQuestion({ "ピックアップ": false }), false);
  // 参加者が「Pick Up Question」というラジオネームで投稿しても、通常の質問として扱う
  assert.equal(isPickUpQuestion({ "ラジオネーム": "Pick Up Question", "ピックアップ": false }), false);
  assert.equal(isPickUpQuestion({ "ラジオネーム": "たろう" }), false);
  assert.equal(isPickUpQuestion(null), false);
  assert.equal(isPickUpQuestion("string"), false);
});

test("isViewingAllGenres: 空と all は「すべて」", () => {
  assert.equal(isViewingAllGenres(""), true);
  assert.equal(isViewingAllGenres(" ALL "), true);
  assert.equal(isViewingAllGenres(undefined), true);
  assert.equal(isViewingAllGenres("学び"), false);
});

test("buildSelectedRowData: 操作パネル用の選択情報を作る", () => {
  assert.deepEqual(buildSelectedRowData(q({ UID: 5, "回答済": true, "参加者ID": " p1 ", "ジャンル": "" })), {
    uid: "5",
    name: "たろう",
    question: "質問です",
    isAnswered: true,
    participantId: "p1",
    genre: "その他",
    isPickup: false
  });
});

test("resolveDisplayScheduleKey: scheduleKey を優先し、無ければ eventId と scheduleId から作る", () => {
  assert.equal(resolveDisplayScheduleKey({ assignment: { scheduleKey: "ev::a", eventId: "x", scheduleId: "y" } }), "ev::a");
  assert.equal(resolveDisplayScheduleKey({ eventId: "ev", scheduleId: "s1" }), "ev::s1");
  assert.equal(resolveDisplayScheduleKey({ assignment: { eventId: "ev", scheduleId: "s2" } }), "ev::s2");
  // 日程IDが無い場合は normalizeScheduleId の既定値になる（従来の実装と同じ）
  assert.equal(resolveDisplayScheduleKey({ eventId: "ev" }), "ev::__default_schedule__");
  assert.equal(resolveDisplayScheduleKey(null), "");
});

test("filterQuestionList: タブ・ジャンル・日程で絞り込み、新しい順に並べる", () => {
  const list = [
    q({ UID: "a", __ts: 1 }),
    q({ UID: "b", __ts: 3, "日程": "ev::s2" }),
    q({ UID: "c", __ts: 2, "ジャンル": "恋愛" }),
    q({ UID: "p", __ts: 4, "ピックアップ": true, "日程": "other" })
  ];
  const uids = (items) => items.map((item) => item.UID);
  assert.deepEqual(uids(filterQuestionList(list)), ["p", "b", "c", "a"]);
  assert.deepEqual(uids(filterQuestionList(list, { scheduleKey: "ev::s1" })), ["p", "c", "a"]);
  assert.deepEqual(uids(filterQuestionList(list, { subTab: "normal", scheduleKey: "ev::s1" })), ["c", "a"]);
  assert.deepEqual(uids(filterQuestionList(list, { subTab: "puq" })), ["p"]);
  assert.deepEqual(uids(filterQuestionList(list, { genre: "恋愛" })), ["c"]);
  assert.deepEqual(filterQuestionList(null), []);
});

test("filterQuestionList: __scheduleKey を日程より優先し、ジャンル未設定は「その他」扱い", () => {
  const list = [q({ UID: "a", __scheduleKey: "ev::s9", "ジャンル": "" })];
  assert.equal(filterQuestionList(list, { scheduleKey: "ev::s9", genre: "その他" }).length, 1);
  assert.equal(filterQuestionList(list, { scheduleKey: "ev::s1" }).length, 0);
});

test("isLiveQuestion: uid があれば uid だけで照合する", () => {
  const live = normalizeLiveReference({ uid: "u1", name: "別人", question: "別" });
  assert.equal(isLiveQuestion(q(), live), true);
  assert.equal(isLiveQuestion(q({ UID: "u2" }), live), false);
});

test("isLiveQuestion: uid が無ければ参加者IDまたはラジオネームと質問文で照合する", () => {
  assert.equal(isLiveQuestion(q(), normalizeLiveReference({ name: "たろう", question: "質問です" })), true);
  assert.equal(
    isLiveQuestion(q({ "参加者ID": "p1", "ラジオネーム": "" }), normalizeLiveReference({ participantId: "p1", question: "質問です" })),
    true
  );
  assert.equal(isLiveQuestion(q(), normalizeLiveReference({ name: "たろう", question: "違う質問" })), false);
  assert.equal(isLiveQuestion(q({ "ラジオネーム": "" }), normalizeLiveReference({ name: "", question: "質問です" })), false);
  assert.equal(isLiveQuestion(q(), normalizeLiveReference(null)), false);
});
