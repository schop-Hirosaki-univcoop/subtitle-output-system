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
  assert.equal(steps.length, 6);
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
    message: "管理者権限を確認しています…"
  });
  assert.equal(
    describePreflightProgress({ stage: "userSheet", phase: "success", payload: { totalUsers: 12 } }).message,
    "アクセス権限を確認しました（登録ユーザー 12 件）。イベント情報を取得しています…"
  );
  assert.match(describePreflightProgress({ stage: "mirror", phase: "success", payload: { fallback: true } }).message, /取得できた範囲で続行/);
  assert.deepEqual(describePreflightProgress({ stage: "mirror", phase: "error", payload: { message: "失敗" } }), {
    stepKey: "preflight-data",
    state: "error",
    message: "失敗",
    isError: true
  });
  assert.equal(describePreflightProgress({ stage: "other", phase: "start" }), null);
  assert.equal(describePreflightProgress(null), null);
});
