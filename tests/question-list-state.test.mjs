import { test } from "node:test";
import assert from "node:assert/strict";
import { reactive, markRaw } from "vue";

import {
  buildQuestionCards,
  visibleQuestions,
  setChecked,
  setAllChecked,
  keepVisibleChecks,
  selectAllStateOf
} from "../src/operator/question-list-state.js";
import { createQuestionListController, settleLoadingUids } from "../src/operator/question-list-controller.js";
import { normalizeLiveReference } from "../scripts/operator/question-list-model.js";

const question = (uid, extra = {}) => ({
  UID: uid,
  ラジオネーム: `名前${uid}`,
  "質問・お悩み": `質問${uid}`,
  ジャンル: "学び",
  __scheduleKey: "ev::s1",
  __ts: Number(uid.replace(/\D/g, "")) || 0,
  ...extra
});

const freshState = () =>
  reactive({
    questions: markRaw([]),
    filter: { subTab: "all", genre: "", scheduleKey: "" },
    selectedUid: "",
    live: normalizeLiveReference(null),
    flashUid: "",
    loadingUids: markRaw(new Set()),
    checkedUids: markRaw(new Set())
  });

function fakeApp(state = {}) {
  const app = {
    state: { allQuestions: [], currentSubTab: "all", currentGenre: "", selectedRowData: null, lastDisplayedUid: null, ...state },
    dom: {}
  };
  return { app };
}

const controllerFor = (app, state) =>
  createQuestionListController(app, {
    resolveNormalScheduleKey: () => "ev::s1",
    loading: { uids: new Set(), states: new Map() },
    state,
    doc: null
  });

test("質問の一覧：カードに渡す値。ジャンルは「すべて」を見ているときだけ出す", () => {
  const [card] = buildQuestionCards([question("q1", { 回答済: true, ピックアップ: true })], "");
  assert.equal(card.uid, "q1");
  assert.equal(card.text, "質問q1");
  assert.equal(card.genre, "学び");
  assert.equal(card.answered, true);
  assert.equal(card.pickup, true);
  assert.equal(buildQuestionCards([question("q1")], "学び")[0].genre, "");
});

test("質問の一覧：OperatorApp の state を読み、日程とタブで絞り込んで新しい順に並べる", () => {
  const state = freshState();
  const { app } = fakeApp({
    allQuestions: [question("q1"), question("q2"), question("q3", { __scheduleKey: "ev::s2" })]
  });
  controllerFor(app, state).refresh();
  assert.deepEqual(visibleQuestions(state).map((item) => item.UID), ["q2", "q1"]);
});

test("質問の一覧：カードを押すと選び、もう一度押すと外す。selectedRowData に書き戻す", () => {
  const state = freshState();
  const { app } = fakeApp({ allQuestions: [question("q1")] });
  const controller = controllerFor(app, state);
  controller.refresh();
  controller.select("q1");
  assert.equal(state.selectedUid, "q1");
  assert.equal(app.state.selectedRowData.uid, "q1");
  controller.select("q1");
  assert.equal(state.selectedUid, "");
  assert.equal(app.state.selectedRowData, null);
});

test("質問の一覧：選んでいた質問が絞り込みで見えなくなったら、選択を外す", () => {
  const state = freshState();
  const { app } = fakeApp({ allQuestions: [question("q1")] });
  const controller = controllerFor(app, state);
  controller.refresh();
  controller.select("q1");
  app.state.currentGenre = "暮らし";
  controller.refresh();
  assert.equal(state.selectedUid, "");
  assert.equal(app.state.selectedRowData, null);
});

test("質問の一覧：送出した直後の質問を光らせ、state の印は消す", () => {
  const state = freshState();
  const { app } = fakeApp({ allQuestions: [question("q1")], lastDisplayedUid: "q1" });
  controllerFor(app, state).refresh();
  assert.equal(state.flashUid, "q1");
  assert.equal(app.state.lastDisplayedUid, null);
});

test("質問の一覧：未回答に戻す操作が反映されたら、読み込み中の印を外す", () => {
  const uids = new Set(["q1", "q2"]);
  const states = new Map([
    ["q1", { expectedAnswered: false, previousAnswered: true }],
    ["q2", { expectedAnswered: false, previousAnswered: true }]
  ]);
  const remaining = settleLoadingUids([question("q1", { 回答済: false }), question("q2", { 回答済: true })], uids, states);
  assert.deepEqual([...remaining], ["q2"]);
  assert.deepEqual([...uids], ["q2"]);
});

test("質問の一覧：チェックの付け外しと全選択。全選択の形（すべて・一部）", () => {
  const state = freshState();
  const { app } = fakeApp({ allQuestions: [question("q1"), question("q2")] });
  const controller = controllerFor(app, state);
  controller.refresh();
  controller.check("q1", true);
  assert.deepEqual([...state.checkedUids], ["q1"]);
  assert.deepEqual(selectAllStateOf(state), { checked: false, indeterminate: true });
  setAllChecked(true, state);
  assert.deepEqual(selectAllStateOf(state), { checked: true, indeterminate: false });
  setChecked("q2", false, state);
  assert.deepEqual([...state.checkedUids], ["q1"]);
  setAllChecked(false, state);
  assert.deepEqual(selectAllStateOf(state), { checked: false, indeterminate: false });
});

test("質問の一覧：絞り込みで見えなくなった質問のチェックは外れる", () => {
  const state = freshState();
  const { app } = fakeApp({ allQuestions: [question("q1"), question("q2", { ジャンル: "暮らし" })] });
  const controller = controllerFor(app, state);
  controller.refresh();
  setAllChecked(true, state);
  app.state.currentGenre = "学び";
  controller.refresh();
  assert.deepEqual([...state.checkedUids], ["q1"]);
  keepVisibleChecks(state);
  assert.deepEqual([...state.checkedUids], ["q1"]);
});

test("質問の一覧：Esc で選択を外す。ほかで使われた Esc（preventDefault 済み）では外さない", () => {
  const state = freshState();
  const { app } = fakeApp({ allQuestions: [question("q1")] });
  const listeners = {};
  const doc = { addEventListener: (type, fn) => (listeners[type] = fn), removeEventListener: () => {} };
  const controller = createQuestionListController(app, {
    resolveNormalScheduleKey: () => "ev::s1",
    loading: { uids: new Set(), states: new Map() },
    state,
    doc
  });
  controller.start();
  controller.refresh();
  controller.select("q1");
  listeners.keydown({ key: "Escape", defaultPrevented: true });
  assert.equal(state.selectedUid, "q1");
  listeners.keydown({ key: "Escape", defaultPrevented: false });
  assert.equal(state.selectedUid, "");
  controller.stop();
});
