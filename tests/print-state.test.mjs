import { test } from "node:test";
import assert from "node:assert/strict";

import { loadPrintSettings, settingsFromForm } from "../src/events/print-state.js";

test("settingsFromForm は、見出しを出さないなら見出しのくり返しも外す", () => {
  const base = loadPrintSettings({ getItem: () => null });
  assert.equal(settingsFromForm({ ...base, showHeader: false, repeatHeader: true }).repeatHeader, false);
  assert.equal(settingsFromForm({ ...base, showHeader: true, repeatHeader: true }).repeatHeader, true);
});

test("loadPrintSettings は、覚えた設定を読み、壊れていれば決まりの設定にする", () => {
  const defaults = loadPrintSettings({ getItem: () => null });
  assert.equal(loadPrintSettings({ getItem: () => JSON.stringify({ ...defaults, orientation: "landscape" }) }).orientation, "landscape");
  assert.deepEqual(loadPrintSettings({ getItem: () => "{壊れた" }), defaults);
});
