import { test } from "node:test";
import assert from "node:assert/strict";

import { createEventQuestionSource } from "../scripts/operator/event-question-source.js";

/** onValue の代わり。購読中のものを記録し、あとから値を流せるようにする */
function fakeOps() {
  const listeners = new Set();
  const ops = {
    ref: (_db, path) => ({ path }),
    orderByChild: (key) => ({ key }),
    equalTo: (value) => ({ value }),
    query: (ref, order, equal) => ({ path: ref.path, key: order.key, value: equal.value }),
    onValue: (target, callback) => {
      const entry = { target, callback };
      listeners.add(entry);
      return () => listeners.delete(entry);
    }
  };
  const push = (match, value) => {
    listeners.forEach((entry) => {
      if (match(entry.target)) entry.callback({ val: () => value });
    });
  };
  return { ops, listeners, push };
}

const paths = { tokens: "questionIntake/tokens", normal: "questions/normal", pickup: "questions/pickup" };

function setup() {
  const fake = fakeOps();
  const changes = [];
  const pickups = [];
  const source = createEventQuestionSource({
    database: {},
    ops: fake.ops,
    paths,
    onChange: (value) => changes.push(value),
    onPickup: (value) => pickups.push(value),
    schedule: (callback) => callback()
  });
  const pushTokens = (eventId, value) =>
    fake.push((t) => t.path === paths.tokens && t.value === eventId, value);
  const pushQuestions = (token, value) => fake.push((t) => t.path === paths.normal && t.value === token, value);
  const pushPickup = (value) => fake.push((t) => t.path === paths.pickup, value);
  return { fake, changes, pickups, source, pushTokens, pushQuestions, pushPickup };
}

test("イベントの token を eventId で絞り、token ごとに質問を token で絞って購読する", () => {
  const { fake, changes, source, pushTokens, pushQuestions } = setup();
  source.setEvent("e1");
  const tokenQuery = [...fake.listeners].find((l) => l.target.path === paths.tokens).target;
  assert.deepEqual(tokenQuery, { path: paths.tokens, key: "eventId", value: "e1" });

  pushTokens("e1", { t1: { eventId: "e1", scheduleId: "s1" }, t2: { eventId: "e1", scheduleId: "s2" } });
  assert.equal(source.tokenCount, 2);
  pushQuestions("t1", { q1: { uid: "q1", token: "t1" } });
  pushQuestions("t2", { q2: { uid: "q2", token: "t2" } });
  const last = changes.at(-1);
  assert.deepEqual(Object.keys(last.normal).sort(), ["q1", "q2"]);
  assert.equal(last.tokens.get("t2").scheduleId, "s2");
});

test("token が消えたら、その token の質問の購読をやめて一覧からも外す", () => {
  const { changes, source, pushTokens, pushQuestions } = setup();
  source.setEvent("e1");
  pushTokens("e1", { t1: { eventId: "e1", scheduleId: "s1" }, t2: { eventId: "e1", scheduleId: "s2" } });
  pushQuestions("t1", { q1: { uid: "q1" } });
  pushQuestions("t2", { q2: { uid: "q2" } });
  pushTokens("e1", { t1: { eventId: "e1", scheduleId: "s1" } });
  assert.equal(source.tokenCount, 1);
  assert.deepEqual(Object.keys(changes.at(-1).normal), ["q1"]);
});

test("イベントを変えると、前のイベントの購読をやめ、前の質問を残さない", () => {
  const { fake, changes, source, pushTokens, pushQuestions } = setup();
  source.setEvent("e1");
  pushTokens("e1", { t1: { eventId: "e1", scheduleId: "s1" } });
  pushQuestions("t1", { q1: { uid: "q1" } });
  source.setEvent("e2");
  assert.equal(changes.at(-1).eventId, "e2");
  assert.deepEqual(changes.at(-1).normal, {});
  const remaining = [...fake.listeners].map((l) => l.target);
  assert.equal(remaining.some((t) => t.value === "e1" || t.value === "t1"), false);
  // 遅れて届いた前のイベントの token は無視する
  pushTokens("e1", { t9: { eventId: "e1", scheduleId: "s1" } });
  assert.equal(source.tokenCount, 0);
});

test("同じイベントを選び直しても購読し直さない。Pick Up Question はイベントに関係なく1回だけ購読する", () => {
  const { fake, source, pushPickup, changes } = setup();
  source.setEvent("e1");
  const before = fake.listeners.size;
  source.setEvent("e1");
  assert.equal(fake.listeners.size, before);
  source.setEvent("");
  assert.equal([...fake.listeners].filter((l) => l.target.path === paths.pickup).length, 1);
  pushPickup({ p1: { uid: "p1" } });
  assert.deepEqual(Object.keys(changes.at(-1).pickup), ["p1"]);
});

test("stop ですべての購読をやめる", () => {
  const { fake, source, pushTokens } = setup();
  source.setEvent("e1");
  pushTokens("e1", { t1: { eventId: "e1", scheduleId: "s1" } });
  source.stop();
  assert.equal(fake.listeners.size, 0);
});

test("Pick Up Question が変わったときだけ onPickup に渡す（通常の質問の変化では呼ばない）", () => {
  const { pickups, source, pushTokens, pushQuestions, pushPickup } = setup();
  source.setEvent("e1");
  pushPickup({ p1: { uid: "p1" } });
  pushTokens("e1", { t1: { eventId: "e1", scheduleId: "s1" } });
  pushQuestions("t1", { q1: { uid: "q1" } });
  assert.equal(pickups.length, 1);
  assert.deepEqual(Object.keys(pickups[0]), ["p1"]);
});
