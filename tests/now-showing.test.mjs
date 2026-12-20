import { test } from "node:test";
import assert from "node:assert/strict";

import { lampOf, normalizeNowShowing, areNowShowingEqual, nowShowingSummary } from "../src/lib/now-showing.js";

test("表示の段階から、帯のランプと文字", () => {
  assert.deepEqual(lampOf("visible"), { lamp: "is-visible", phase: "visible" });
  assert.deepEqual(lampOf("hiding"), { lamp: "is-showing", phase: "hiding" });
  assert.deepEqual(lampOf(undefined), { lamp: "is-hidden", phase: "-" });
});

test("nowShowing は uid から質問を引く。uid が無ければ表示していないとする", () => {
  const questionsByUid = new Map([["q1", { name: " りんご ", question: "質問", genre: "学び" }]]);
  const allQuestions = [{ UID: "q1", ピックアップ: false }, { UID: "p1", ラジオネーム: "Pick Up Question", "質問・お悩み": "PQ", ピックアップ: true }];
  assert.deepEqual(normalizeNowShowing({ uid: "q1" }, { questionsByUid, allQuestions }), {
    uid: "q1",
    name: "りんご",
    question: "質問",
    genre: "学び",
    pickup: false
  });
  assert.equal(normalizeNowShowing({ uid: "p1" }, { questionsByUid, allQuestions }).pickup, true);
  assert.equal(normalizeNowShowing({ name: "古い", question: "q" }), null);
  assert.deepEqual(normalizeNowShowing({ uid: "gone" }, { questionsByUid, allQuestions }), { uid: "gone", name: "", question: "" });
  assert.equal(normalizeNowShowing(null), null);
});

test("同じ表示かどうか", () => {
  assert.equal(areNowShowingEqual(null, null), true);
  assert.equal(areNowShowingEqual({ uid: "a" }, null), false);
  assert.equal(areNowShowingEqual({ uid: "a", pickup: false }, { uid: "a" }), true);
  assert.equal(areNowShowingEqual({ uid: "a", question: "x" }, { uid: "a", question: "y" }), false);
});

test("帯のオンエア：ラジオネームと質問（HTML は escape する）。Pick Up は名前だけ", () => {
  assert.deepEqual(nowShowingSummary(null), { titleHtml: "（送出なし）", questionHtml: "" });
  const normal = nowShowingSummary({ name: "<b>", question: "a&b" });
  assert.equal(normal.titleHtml, "ラジオネーム：&lt;b&gt;");
  assert.equal(normal.questionHtml, "a&amp;b");
  assert.equal(nowShowingSummary({ name: "Pick Up Question", question: "q", pickup: true }).titleHtml, "Pick Up Question");
});
