import { test } from "node:test";
import assert from "node:assert/strict";

import { createOperatorPresenceStore } from "../scripts/operator/operator-presence-store.js";

function setup() {
  const subscriptions = [];
  const store = createOperatorPresenceStore({
    subscribe: (eventId, onValue, onError) => {
      const sub = { eventId, onValue, onError, stopped: false };
      subscriptions.push(sub);
      return () => {
        sub.stopped = true;
      };
    }
  });
  const active = () => subscriptions.filter((sub) => !sub.stopped);
  return { store, subscriptions, active };
}

test("同じイベントを2人が見ても、購読は1つ。届いた中身を2人に同じものとして渡す", () => {
  const { store, active } = setup();
  const a = [];
  const b = [];
  store.watch("e1", (raw) => a.push(raw));
  store.watch("e1", (raw) => b.push(raw));
  assert.equal(active().length, 1);
  active()[0].onValue({ s1: { uid: "u1" } });
  assert.equal(a.length, 1);
  assert.equal(b.length, 1);
  assert.equal(a[0], b[0]);
  assert.equal(Object.isFrozen(a[0]), true);
});

test("あとから見始めた人には、届いている中身をすぐ渡す", () => {
  const { store, active } = setup();
  store.watch("e1", () => {});
  active()[0].onValue({ s1: { uid: "u1" } });
  const late = [];
  store.watch("e1", (raw) => late.push(raw));
  assert.deepEqual(Object.keys(late[0]), ["s1"]);
});

test("最後の人が見るのをやめたら購読をやめる。別のイベントは別の購読", () => {
  const { store, active } = setup();
  const stopA = store.watch("e1", () => {});
  const stopB = store.watch("e1", () => {});
  const stopC = store.watch("e2", () => {});
  assert.equal(store.size, 2);
  stopA();
  assert.equal(active().length, 2);
  stopB();
  stopB();
  assert.deepEqual(active().map((sub) => sub.eventId), ["e2"]);
  stopC();
  assert.equal(store.size, 0);
});

test("読めなかったときは、見ている人に伝える。イベントが空なら購読しない", () => {
  const { store, active, subscriptions } = setup();
  const errors = [];
  store.watch("e1", () => {}, (error) => errors.push(error));
  active()[0].onError(new Error("denied"));
  assert.equal(errors.length, 1);
  store.watch("", () => {});
  assert.equal(subscriptions.length, 1);
});
