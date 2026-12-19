import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildEventsById,
  buildScheduleMetadata,
  buildTokensMap,
  buildQuestionsByUid,
  normalizeQuestionRecord,
  buildQuestionList
} from "../src/lib/operator-questions.js";

const eventsById = buildEventsById({ e1: { name: " 春 " } });
const scheduleMetadata = buildScheduleMetadata({ e1: { s1: { label: "1日目", startAt: "2026-12-19T10:00" }, s2: { date: "2026-12-20" } } }, eventsById);
const tokensByToken = buildTokensMap(new Map([["t1", { eventId: "e1", scheduleId: "s1" }], ["bad", { eventId: "", scheduleId: "s1" }]]));
const maps = { scheduleMetadata, eventsById, tokensByToken };

test("イベントと日程とリンクを、引ける形にする", () => {
  assert.equal(eventsById.get("e1").name, "春");
  assert.equal(scheduleMetadata.get("e1::s1").eventName, "春");
  assert.equal(scheduleMetadata.get("e1::s2").label, "2026-12-20");
  assert.deepEqual([...tokensByToken.keys()], ["t1"]);
  assert.equal(tokensByToken.get("t1").scheduleKey, "e1::s1");
});

test("buildQuestionsByUid は、通常と Pick Up をまとめ、Pick Up に印を付ける", () => {
  const map = buildQuestionsByUid({ normal: { a: { question: "x" } }, pickup: { p: { uid: "p1", question: "y" } } });
  assert.equal(map.get("a").type, "normal");
  assert.equal(map.get("p1").pickup, true);
});

test("normalizeQuestionRecord は、リンクから日程を決める", () => {
  const row = normalizeQuestionRecord({ uid: "a", name: "りんご", question: "q", token: "t1", genre: "学び" }, maps);
  assert.equal(row.日程, "e1::s1");
  assert.equal(row.日程表示, "1日目");
  assert.equal(row.イベント名, "春");
  assert.equal(row.開始日時, "2026-12-19T10:00");
  assert.equal(normalizeQuestionRecord({ uid: "b", token: "none" }, maps).日程, "");
});

test("buildQuestionList は、質問の状態をその日程の場所から重ねる", () => {
  const list = buildQuestionList(
    buildQuestionsByUid({ normal: { a: { token: "t1" }, b: { token: "t1" } } }),
    { eventId: "e1", branch: { s1: { a: { answered: true, selecting: false } } } },
    { eventId: "e1", scheduleId: "s1" },
    maps
  );
  assert.equal(list.find((row) => row.UID === "a").回答済, true);
  assert.equal(list.find((row) => row.UID === "b").回答済, false);
});
