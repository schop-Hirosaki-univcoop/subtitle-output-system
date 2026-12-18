import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isPickUpQuestion,
  isViewingAllGenres,
  buildSelectedRowData,
  resolveDisplayScheduleKey,
  filterQuestionList,
  normalizeLiveReference,
  isLiveQuestion,
  resolveQuestionStatusLocation,
  selectQuestionStatus,
  belongsToChannelEvent,
  findQuestionForNowShowing,
  addQuestionStatusUpdates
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

test("resolveQuestionStatusLocation: Pick Up Question はチャンネルの日程、通常の質問はその質問の日程", () => {
  const channel = { eventId: "ev", scheduleId: "s1" };
  assert.deepEqual(resolveQuestionStatusLocation({ UID: "p", "ピックアップ": true, "日程ID": "s9" }, channel), { eventId: "ev", scheduleId: "s1" });
  assert.deepEqual(resolveQuestionStatusLocation({ UID: "n", "イベントID": "ev", "日程ID": "s2" }, channel), { eventId: "ev", scheduleId: "s2" });
  assert.deepEqual(resolveQuestionStatusLocation({ UID: "n" }, channel), { eventId: "ev", scheduleId: "s1" });
});

test("belongsToChannelEvent: 同じイベントの質問と Pick Up Question だけ true", () => {
  const channel = { eventId: "ev", scheduleId: "s1" };
  assert.equal(belongsToChannelEvent({ "イベントID": "ev" }, channel), true);
  assert.equal(belongsToChannelEvent({ "イベントID": "other" }, channel), false);
  assert.equal(belongsToChannelEvent({ "イベントID": "", "ピックアップ": true }, channel), true);
});

test("findQuestionForNowShowing: uid で探し、uid の無い古いデータはラジオネームと質問文で探す", () => {
  const questions = [
    { UID: "a", "ラジオネーム": "A", "質問・お悩み": "qa" },
    { UID: "b", "ラジオネーム": "B", "質問・お悩み": "qb" }
  ];
  assert.equal(findQuestionForNowShowing(questions, { uid: "b" }).UID, "b");
  assert.equal(findQuestionForNowShowing(questions, { uid: "zzz" }), null);
  assert.equal(findQuestionForNowShowing(questions, { name: "A", question: "qa" }).UID, "a");
  assert.equal(findQuestionForNowShowing(questions, { uid: "" }), null);
  assert.equal(findQuestionForNowShowing(questions, null), null);
});

test("addQuestionStatusUpdates: 置き場所のパスで書き足し、後から書いた値が優先される", () => {
  const channel = { eventId: "ev", scheduleId: "s1" };
  const updates = {};
  addQuestionStatusUpdates(updates, { UID: "n", "イベントID": "ev", "日程ID": "s2" }, channel, { selecting: false });
  addQuestionStatusUpdates(updates, { UID: "p", "ピックアップ": true }, channel, { selecting: false, answered: true });
  addQuestionStatusUpdates(updates, { UID: "n", "イベントID": "ev", "日程ID": "s2" }, channel, { selecting: true });
  addQuestionStatusUpdates(updates, { UID: "" }, channel, { selecting: true });
  assert.deepEqual(updates, {
    "questionStatus/ev/s2/n/selecting": true,
    "questionStatus/ev/s1/p/selecting": false,
    "questionStatus/ev/s1/p/answered": true
  });
});

test("selectQuestionStatus: Pick Up Question はチャンネルの日程の状態だけを使う（ほかの日程で回答済みでも未回答）", () => {
  const eventStatus = {
    eventId: "ev",
    branch: {
      s1: { p1: { answered: true, selecting: false, updatedAt: 1 } },
      s2: { p1: { answered: false, selecting: true, updatedAt: 2 } }
    }
  };
  const puq = { UID: "p1", ピックアップ: true, イベントID: "", 日程ID: "" };
  assert.deepEqual(selectQuestionStatus(eventStatus, puq, { eventId: "ev", scheduleId: "s2" }), {
    answered: false,
    selecting: true,
    updatedAt: 2
  });
  assert.equal(selectQuestionStatus(eventStatus, puq, { eventId: "ev", scheduleId: "s3" }), null);
});

test("selectQuestionStatus: 通常の質問は、その質問の日程の状態を使う", () => {
  const eventStatus = { eventId: "ev", branch: { s1: { q1: { answered: true } }, s2: {} } };
  const question = { UID: "q1", ピックアップ: false, イベントID: "ev", 日程ID: "s1" };
  assert.equal(selectQuestionStatus(eventStatus, question, { eventId: "ev", scheduleId: "s2" }).answered, true);
});

test("selectQuestionStatus: ほかのイベントの状態は使わない", () => {
  const eventStatus = { eventId: "ev-old", branch: { s1: { p1: { answered: true } } } };
  const puq = { UID: "p1", ピックアップ: true };
  assert.equal(selectQuestionStatus(eventStatus, puq, { eventId: "ev", scheduleId: "s1" }), null);
  assert.equal(selectQuestionStatus(null, puq, { eventId: "ev", scheduleId: "s1" }), null);
});

test("selectQuestionStatus: 書き込む場所（addQuestionStatusUpdates）と読む場所が同じ", () => {
  const channel = { eventId: "ev", scheduleId: "" };
  const cases = [
    { UID: "p1", ピックアップ: true, イベントID: "", 日程ID: "" },
    { UID: "q1", ピックアップ: false, イベントID: "ev", 日程ID: "s1" },
    { UID: "q2", ピックアップ: false, イベントID: "ev", 日程ID: "" }
  ];
  for (const question of cases) {
    const updates = addQuestionStatusUpdates({}, question, channel, { answered: true });
    const branch = {};
    for (const path of Object.keys(updates)) {
      const [, eventId, scheduleId, uid] = path.split("/");
      assert.equal(eventId, "ev");
      branch[scheduleId] = { ...branch[scheduleId], [uid]: { answered: true } };
    }
    assert.equal(selectQuestionStatus({ eventId: "ev", branch }, question, channel)?.answered, true, question.UID);
  }
});
