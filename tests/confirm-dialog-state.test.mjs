import { test } from "node:test";
import assert from "node:assert/strict";

import { createConfirmDialogState, applyConfirmOptions } from "../src/shared/confirm-dialog-state.js";

test("確認のダイアログ：中身を入れる。無い項目は決まった文、tone は danger 以外を primary にする", () => {
  const state = createConfirmDialogState();
  applyConfirmOptions(state, { title: "削除", description: "消しますか？", confirmLabel: "削除する", tone: "danger" });
  assert.deepEqual({ ...state }, { title: "削除", description: "消しますか？", confirmLabel: "削除する", cancelLabel: "キャンセル", tone: "danger" });
  applyConfirmOptions(state, { tone: "info" });
  assert.deepEqual({ ...state }, { title: "確認", description: "", confirmLabel: "実行する", cancelLabel: "キャンセル", tone: "primary" });
});
