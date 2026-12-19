import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createCsvContent,
  buildNormalQuestionCsvRows,
  scheduleKeyParts,
  buildNormalQuestionFilename,
  selectCsvQuestions
} from "../src/lib/question-csv.js";

test("CSV の文：カンマ・改行・引用符を含む値は囲み、行は CRLF でつなぐ", () => {
  assert.equal(createCsvContent([["a", 'b"c'], ["1,2", null]]), 'a,"b""c"\r\n"1,2",');
});

test("通常質問の行：見出しと、回答状況", () => {
  const rows = buildNormalQuestionCsvRows([{ UID: "q1", 回答済: true }]);
  assert.equal(rows[0][0], "UID");
  assert.equal(rows[0].at(-1), "回答状況");
  assert.equal(rows[1][0], "q1");
  assert.equal(rows[1].at(-1), "回答済");
});

test("日程のキーから、イベントと日程（日程の情報があればそちら）", () => {
  const meta = new Map([["ev::s1", { eventId: "ev", scheduleId: "s1" }]]);
  assert.deepEqual(scheduleKeyParts("ev::s1", meta), { eventId: "ev", scheduleId: "s1" });
  assert.deepEqual(scheduleKeyParts("ev::s2", meta), { eventId: "ev", scheduleId: "s2" });
});

test("ファイル名", () => {
  assert.equal(buildNormalQuestionFilename({ scope: "event", answered: true, eventId: "ev" }), "ev_normal_questions_answered_all_schedules.csv");
  assert.equal(buildNormalQuestionFilename({ scope: "schedule", answered: false, eventId: "ev", scheduleId: "s1" }), "ev_s1_normal_questions_unanswered.csv");
});

test("書き出す質問：Pick Up を除き、範囲と回答状況で選んで新しい順", () => {
  const questions = [
    { UID: "a", イベントID: "ev", __scheduleKey: "ev::s1", 回答済: false, __ts: 1 },
    { UID: "b", イベントID: "ev", __scheduleKey: "ev::s2", 回答済: false, __ts: 2 },
    { UID: "c", イベントID: "ev", __scheduleKey: "ev::s1", 回答済: true, __ts: 3 },
    { UID: "p", イベントID: "ev", __scheduleKey: "ev::s1", 回答済: false, ピックアップ: true, __ts: 4 }
  ];
  assert.deepEqual(selectCsvQuestions(questions, { scope: "schedule", scheduleKey: "ev::s1", answered: false }).map((q) => q.UID), ["a"]);
  assert.deepEqual(selectCsvQuestions(questions, { scope: "event", eventId: "ev", answered: false }).map((q) => q.UID), ["b", "a"]);
});
