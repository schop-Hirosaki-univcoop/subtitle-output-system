import { test } from "node:test";
import assert from "node:assert/strict";

import { buildQuestionCards, pendingLoadingUids, selectAllStateOf } from "../src/operator/question-list-state.js";

const question = (uid, extra = {}) => ({
  UID: uid,
  ラジオネーム: `名前${uid}`,
  "質問・お悩み": `質問${uid}`,
  ジャンル: "学び",
  ...extra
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

test("質問の一覧：未回答に戻す操作が反映されたら、読み込み中の印を出さない（まだなら出す）", () => {
  const loading = new Map([
    ["q1", true],
    ["q2", true],
    ["gone", true]
  ]);
  const pending = pendingLoadingUids(loading, [question("q1", { 回答済: false }), question("q2", { 回答済: true })]);
  assert.deepEqual([...pending].sort(), ["gone", "q2"]);
});

test("質問の一覧：全選択のチェックの形（すべて・一部・なし）", () => {
  assert.deepEqual(selectAllStateOf(2, 2), { checked: true, indeterminate: false });
  assert.deepEqual(selectAllStateOf(2, 1), { checked: false, indeterminate: true });
  assert.deepEqual(selectAllStateOf(2, 0), { checked: false, indeterminate: false });
  assert.deepEqual(selectAllStateOf(0, 0), { checked: false, indeterminate: false });
});
