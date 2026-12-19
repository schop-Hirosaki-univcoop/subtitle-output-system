import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createStatusSteps,
  setStepState,
  activeStepOf,
  failedStepOf,
  loginErrorMessage,
  describePreflightProgress
} from "../src/login/login-steps.js";

test("ログインの段階：状態に合わせて印を変え、進めている段階・失敗の印を付ける段階を求める", () => {
  const steps = createStatusSteps();
  assert.equal(steps.length, 4);
  assert.ok(steps.every((step) => step.state === "pending" && step.icon === "•"));
  setStepState(steps, "popup", "complete");
  setStepState(steps, "preflight-admin", "active");
  assert.equal(steps[0].icon, "✔");
  assert.equal(activeStepOf(steps), "preflight-admin");
  assert.equal(failedStepOf(steps), "preflight-admin");
  setStepState(steps, "preflight-admin", "error");
  assert.equal(steps[1].icon, "!");
  assert.equal(activeStepOf(steps), null);
  assert.equal(failedStepOf(steps), "preflight-admin");
  steps.forEach((step) => setStepState(steps, step.step, "complete"));
  assert.equal(failedStepOf(steps), "redirect");
});

test("ログインの失敗の文：ポップアップ・通信・プリフライト", () => {
  assert.equal(loginErrorMessage({ code: "auth/popup-blocked" }), "ポップアップがブロックされました。ブラウザの設定を確認してから再試行してください。");
  assert.match(loginErrorMessage({ code: "auth/network-request-failed" }, { online: false }), /ネットワークに接続できません/);
  assert.match(loginErrorMessage({ code: "auth/network-request-failed" }, { online: true }), /通信エラー/);
  assert.equal(loginErrorMessage({ message: "権限がありません" }, { isPreflightError: true }), "権限がありません");
  assert.equal(loginErrorMessage(null), "ログインに失敗しました。もう一度お試しください。");
});

test("プリフライトの進み具合：段階と文を決める", () => {
  assert.deepEqual(describePreflightProgress({ stage: "ensureAdmin", phase: "start" }), {
    stepKey: "preflight-admin",
    state: "active",
    message: "利用できるアカウントか確認しています…"
  });
  assert.equal(describePreflightProgress({ stage: "ensureAdmin", phase: "success" }).state, "complete");
  assert.deepEqual(describePreflightProgress({ stage: "ensureAdmin", phase: "error", payload: { message: "失敗" } }), {
    stepKey: "preflight-admin",
    state: "error",
    message: "失敗",
    isError: true
  });
  assert.equal(describePreflightProgress({ stage: "other", phase: "start" }), null);
  assert.equal(describePreflightProgress(null), null);
});
