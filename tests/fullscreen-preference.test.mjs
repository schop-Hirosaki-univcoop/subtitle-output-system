import { test } from "node:test";
import assert from "node:assert/strict";

import {
  FULLSCREEN_PREFERENCE_KEY,
  decideFullscreenOnLogin,
  readFullscreenPreference,
  writeFullscreenPreference
} from "../src/events/fullscreen-preference.js";

const memoryStorage = () => {
  const map = new Map();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)) };
};

test("ログインしたとき：初めては確認、前回の選択があれば確認しない", () => {
  assert.equal(decideFullscreenOnLogin({ preference: "", supported: true }), "ask");
  assert.equal(decideFullscreenOnLogin({ preference: "normal", supported: true }), "none");
  assert.equal(decideFullscreenOnLogin({ preference: "fullscreen", supported: true }), "enter-on-first-input");
  assert.equal(decideFullscreenOnLogin({ preference: "", supported: false }), "none", "使えないブラウザでは聞かない");
});

test("選択を保存して読み出す。知らない値や読めないときは「なし」", () => {
  const storage = memoryStorage();
  assert.equal(readFullscreenPreference(storage), "");
  writeFullscreenPreference(storage, "fullscreen");
  assert.equal(readFullscreenPreference(storage), "fullscreen");
  writeFullscreenPreference(storage, "other");
  assert.equal(readFullscreenPreference(storage), "fullscreen", "知らない値は保存しない");
  storage.setItem(FULLSCREEN_PREFERENCE_KEY, "broken");
  assert.equal(readFullscreenPreference(storage), "");
  const throwing = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
  assert.equal(readFullscreenPreference(throwing), "");
  assert.doesNotThrow(() => writeFullscreenPreference(throwing, "normal"));
});
