import { test } from "node:test";
import assert from "node:assert/strict";

import { isPickupLabel, resolveTelopContent, createNowShowingWatcher } from "../scripts/display/now-showing.js";

test("resolveTelopContent: 質問のレコードから文とラジオネームを読む", () => {
  const content = resolveTelopContent({
    data: { uid: "q1" },
    normal: { name: "りんご", question: " 質問 ", genre: "学び" },
    pickup: null
  });
  assert.deepEqual(content, {
    uid: "q1",
    name: "りんご",
    question: "質問",
    genre: "学び",
    pickup: false,
    noLabel: false,
    hasQuestion: true
  });
});

test("resolveTelopContent: Pick Up Question はラジオネームの見出しを出さない", () => {
  const content = resolveTelopContent({
    data: { uid: "p1" },
    normal: null,
    pickup: { name: "Pick Up Question", question: "Q", type: "pickup" }
  });
  assert.equal(content.pickup, true);
  assert.equal(content.noLabel, true);
  assert.equal(isPickupLabel("Pick Up  Question", false), true);
  assert.equal(isPickupLabel("太郎", false), false);
});

test("resolveTelopContent: 質問のレコードから出し、質問が無ければ消す（nowShowing に直接入った文は使わない）", () => {
  assert.equal(resolveTelopContent({ data: { uid: "q1", question: "直接" }, normal: { question: "レコード" }, pickup: null }).question, "レコード");
  assert.equal(resolveTelopContent({ data: null, normal: null, pickup: null }).hasQuestion, false);
  assert.equal(resolveTelopContent({ data: { uid: "gone" }, normal: null, pickup: null }).hasQuestion, false);
});

function createFakeOps() {
  const listeners = new Map();
  return {
    listeners,
    ops: {
      ref: (_db, path) => ({ path }),
      onValue: ({ path }, callback) => {
        listeners.set(path, callback);
        return () => listeners.delete(path);
      }
    },
    push: (path, value) => listeners.get(path)?.({ val: () => value })
  };
}

const paths = { normal: (uid) => `questions/normal/${uid}`, pickup: (uid) => `questions/pickup/${uid}` };

test("createNowShowingWatcher: 2つのレコードが届くまで出さず、届いたら出す", () => {
  const fake = createFakeOps();
  const shown = [];
  const watcher = createNowShowingWatcher({ database: {}, ops: fake.ops, paths, onContent: (c) => shown.push(c) });
  watcher.setNowShowing({ uid: "q1" });
  assert.equal(shown.length, 0);
  fake.push("questions/normal/q1", { name: "A", question: "質問A" });
  assert.equal(shown.length, 0, "pickup がまだ届いていない");
  fake.push("questions/pickup/q1", null);
  assert.equal(shown.at(-1).question, "質問A");
});

test("createNowShowingWatcher: 表示中の質問を編集すると、そのまま出し直す", () => {
  const fake = createFakeOps();
  const shown = [];
  const watcher = createNowShowingWatcher({ database: {}, ops: fake.ops, paths, onContent: (c) => shown.push(c) });
  watcher.setNowShowing({ uid: "q1" });
  fake.push("questions/normal/q1", { question: "誤字あり" });
  fake.push("questions/pickup/q1", null);
  fake.push("questions/normal/q1", { question: "誤字なし" });
  assert.equal(shown.at(-1).question, "誤字なし");
});

test("createNowShowingWatcher: 切り替えたら前の質問の購読をやめ、前の質問を後から出さない", () => {
  const fake = createFakeOps();
  const shown = [];
  const watcher = createNowShowingWatcher({ database: {}, ops: fake.ops, paths, onContent: (c) => shown.push(c) });
  watcher.setNowShowing({ uid: "q1" });
  const oldNormal = fake.listeners.get("questions/normal/q1");
  // q1 のレコードが届く前に、送出クリア
  watcher.setNowShowing({ uid: "" });
  assert.equal(shown.at(-1).hasQuestion, false);
  assert.equal(fake.listeners.has("questions/normal/q1"), false);
  // 遅れて q1 のレコードが届いても、出さない
  oldNormal({ val: () => ({ question: "古い質問" }) });
  assert.equal(shown.at(-1).hasQuestion, false);
});

test("createNowShowingWatcher: 同じ質問のまま nowShowing が更新されても、購読し直さない", () => {
  const fake = createFakeOps();
  let subscribeCount = 0;
  const ops = {
    ref: fake.ops.ref,
    onValue: (ref, callback) => {
      subscribeCount += 1;
      return fake.ops.onValue(ref, callback);
    }
  };
  const watcher = createNowShowingWatcher({ database: {}, ops, paths, onContent: () => {} });
  watcher.setNowShowing({ uid: "q1" });
  watcher.setNowShowing({ uid: "q1", updatedAt: 2 });
  assert.equal(subscribeCount, 2);
  watcher.dispose();
  assert.equal(fake.listeners.size, 0);
});

test("createNowShowingWatcher: 承認前に読めなかった質問は、retryFailed で読み直して出す（B19）", () => {
  const listeners = new Map();
  const errors = new Map();
  const ops = {
    ref: (_db, path) => ({ path }),
    onValue: ({ path }, callback, onError) => {
      listeners.set(path, callback);
      errors.set(path, onError);
      return () => listeners.delete(path);
    }
  };
  const shown = [];
  const watcher = createNowShowingWatcher({ database: {}, ops, paths, onContent: (c) => shown.push(c), logger: { warn() {} } });
  watcher.setNowShowing({ uid: "q1" });
  // 承認される前：ルールで拒まれる（Firebase は購読を止める）
  errors.get("questions/normal/q1")(new Error("permission_denied"));
  errors.get("questions/pickup/q1")(new Error("permission_denied"));
  assert.equal(shown.at(-1).hasQuestion, false);
  // 承認されたので読み直す
  watcher.retryFailed();
  listeners.get("questions/normal/q1")({ val: () => ({ name: "A", question: "質問A" }) });
  listeners.get("questions/pickup/q1")({ val: () => null });
  assert.equal(shown.at(-1).question, "質問A");
  // 失敗していなければ何もしない
  const before = shown.length;
  watcher.retryFailed();
  assert.equal(shown.length, before);
});
