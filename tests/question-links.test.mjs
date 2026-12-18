import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateQuestionToken,
  buildSharedTokenRecord,
  isUsableSharedToken,
  buildQuestionFormUrl,
  QUESTION_TOKEN_PATTERN
} from "../scripts/shared/question-links.js";
import { webcrypto } from "node:crypto";

test("generateQuestionToken は GAS が受け付ける形式の token を作る", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const token = generateQuestionToken(webcrypto);
    assert.equal(token.length, 32);
    assert.match(token, QUESTION_TOKEN_PATTERN);
    seen.add(token);
  }
  assert.equal(seen.size, 200);
});

test("generateQuestionToken は安全な乱数が無ければ失敗する", () => {
  assert.throws(() => generateQuestionToken(null));
});

test("buildSharedTokenRecord は参加者IDと班番号を空にする", () => {
  const record = buildSharedTokenRecord({ eventId: " e ", scheduleId: "s", now: 5 });
  assert.deepEqual(record, { eventId: "e", scheduleId: "s", participantId: "", groupNumber: "", createdAt: 5, updatedAt: 5 });
});

test("isUsableSharedToken", () => {
  const base = { eventId: "e", scheduleId: "s", participantId: "" };
  const ctx = { eventId: "e", scheduleId: "s", now: 100 };
  assert.equal(isUsableSharedToken(base, ctx), true);
  assert.equal(isUsableSharedToken({ ...base, revoked: true }, ctx), false);
  assert.equal(isUsableSharedToken({ ...base, expiresAt: 50 }, ctx), false);
  assert.equal(isUsableSharedToken({ ...base, expiresAt: 500 }, ctx), true);
  assert.equal(isUsableSharedToken({ ...base, participantId: "p1" }, ctx), false);
  assert.equal(isUsableSharedToken({ ...base, scheduleId: "x" }, ctx), false);
  assert.equal(isUsableSharedToken(null, ctx), false);
});

test("buildQuestionFormUrl", () => {
  assert.equal(
    buildQuestionFormUrl("https://example.com/app/operator.html?x=1", "abc"),
    "https://example.com/app/question-form.html?token=abc"
  );
});
