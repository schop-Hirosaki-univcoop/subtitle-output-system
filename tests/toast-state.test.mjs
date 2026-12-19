import { test } from "node:test";
import assert from "node:assert/strict";

import { toastState, showToast, dismissToast, removeToast, TOAST_DEFAULT_DURATION } from "../src/operator/toast-state.js";
import { consensusToastTitle, showConsensusToast, hideConsensusToast, consensusToastState } from "../src/events/consensus-toast-state.js";

test("知らせ：足すと一覧に入る。種類は success・warning・error（知らないものは success）。時間を決めなければ4秒", () => {
  toastState.items.splice(0);
  showToast("保存しました");
  showToast("失敗しました", "error", { duration: 8000 });
  showToast("中断しました", "warning");
  showToast("情報", "info");
  assert.deepEqual(
    toastState.items.map(({ message, type, duration }) => ({ message, type, duration })),
    [
      { message: "保存しました", type: "success", duration: TOAST_DEFAULT_DURATION },
      { message: "失敗しました", type: "error", duration: 8000 },
      { message: "中断しました", type: "warning", duration: TOAST_DEFAULT_DURATION },
      { message: "情報", type: "success", duration: TOAST_DEFAULT_DURATION }
    ]
  );
});

test("知らせ：空の文は出さない。dismiss で消え始め、removeToast で外れる", () => {
  toastState.items.splice(0);
  assert.equal(typeof showToast("").dismiss, "function");
  assert.equal(toastState.items.length, 0);
  const handle = showToast("確認");
  handle.dismiss();
  assert.equal(toastState.items[0].leaving, true);
  removeToast(toastState.items[0].id);
  assert.equal(toastState.items.length, 0);
  dismissToast(9999);
});

test("日程の確定の知らせ：日程の名前があれば「○○で進行します」", () => {
  assert.equal(consensusToastTitle("1日目"), "テロップ操作は「1日目」で進行します");
  assert.equal(consensusToastTitle(""), "テロップ操作の日程が確定しました");
  showConsensusToast({ label: " 1日目 ", byline: "山田" });
  assert.deepEqual({ ...consensusToastState }, { visible: true, label: "1日目", range: "", byline: "山田" });
  hideConsensusToast();
  assert.equal(consensusToastState.visible, false);
  // 中身は、消える動きの間も残す
  assert.equal(consensusToastState.label, "1日目");
});
