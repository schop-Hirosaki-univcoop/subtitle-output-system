import { test } from "node:test";
import assert from "node:assert/strict";

import { observeProperties } from "../scripts/operator/state-observer.js";

test("observeProperties: 代入で値が変わったときだけ通知する", () => {
  const target = { a: 1, b: "x", other: 0 };
  const calls = [];
  observeProperties(target, ["a", "b"], (key, value, previous) => calls.push([key, value, previous]));

  target.a = 2;
  target.a = 2;
  target.b = "y";
  target.other = 5;

  assert.deepEqual(calls, [
    ["a", 2, 1],
    ["b", "y", "x"]
  ]);
  assert.equal(target.a, 2);
  assert.equal(target.b, "y");
});

test("observeProperties: 存在しないプロパティも対象にでき、列挙・展開できる", () => {
  const target = {};
  const calls = [];
  observeProperties(target, ["late"], (key) => calls.push(key));

  assert.equal(target.late, undefined);
  target.late = "v";
  assert.deepEqual(calls, ["late"]);
  assert.deepEqual({ ...target }, { late: "v" });
  assert.deepEqual(Object.keys(target), ["late"]);
});

test("observeProperties: 解除すると現在の値を持つ普通のプロパティに戻る", () => {
  const target = { a: 1 };
  const calls = [];
  const restore = observeProperties(target, ["a"], (key) => calls.push(key));

  target.a = 2;
  restore();
  target.a = 3;

  assert.deepEqual(calls, ["a"]);
  assert.equal(target.a, 3);
  const descriptor = Object.getOwnPropertyDescriptor(target, "a");
  assert.equal(descriptor.writable, true);
  assert.equal("get" in descriptor, false);
});

test("observeProperties: 中身の書き換えは検知しない", () => {
  const target = { list: [] };
  const calls = [];
  observeProperties(target, ["list"], (key) => calls.push(key));

  target.list.push(1);
  assert.deepEqual(calls, []);
});

test("observeProperties: getter を持つプロパティやオブジェクト以外は対象にしない", () => {
  const target = {};
  Object.defineProperty(target, "computed", { configurable: true, get: () => 1 });
  const calls = [];
  const restore = observeProperties(target, ["computed"], (key) => calls.push(key));
  restore();
  assert.equal(target.computed, 1);

  assert.doesNotThrow(() => observeProperties(null, ["a"], () => {})());
});

test("observeProperties: 同じプロパティを2つの見張りが見張れ、片方を外しても、もう片方は続く", () => {
  const target = { a: 1 };
  const first = [];
  const second = [];
  const stopFirst = observeProperties(target, ["a"], (key, value) => first.push(value));
  const stopSecond = observeProperties(target, ["a"], (key, value) => second.push(value));
  target.a = 2;
  stopFirst();
  target.a = 3;
  assert.deepEqual(first, [2]);
  assert.deepEqual(second, [2, 3]);
  stopSecond();
  target.a = 4;
  assert.deepEqual(second, [2, 3]);
  // 見張りが全部外れたら、普通のプロパティに戻る
  assert.ok("value" in Object.getOwnPropertyDescriptor(target, "a"));
  assert.equal(target.a, 4);
});
