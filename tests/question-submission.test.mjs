import { test } from "node:test";
import assert from "node:assert/strict";

import { submitQuestionRecord } from "../scripts/question-form/submission-service.js";

function createOps({ fail = false } = {}) {
  const calls = [];
  return {
    calls,
    ops: {
      ref: (_db, path = "") => ({ path }),
      update: async (reference, updates) => {
        calls.push({ path: reference.path, updates });
        if (fail) {
          const error = new Error("denied");
          error.code = "PERMISSION_DENIED";
          throw error;
        }
      }
    }
  };
}

const baseParams = () => ({
  database: {},
  controller: new AbortController(),
  token: "tok",
  submission: { radioName: "name", question: "q", questionLength: 1, genre: "その他", formVersion: "1" },
  context: { eventId: "ev" },
  uidGenerator: () => "q_1",
  now: () => 1000
});

test("submitQuestionRecord: 受付記録と質問を1回の update で書き込み、状態は書かない", async () => {
  const { calls, ops } = createOps();
  const result = await submitQuestionRecord({ ...baseParams(), databaseOps: ops });

  assert.deepEqual(result, { queueProcessed: true, questionUid: "q_1" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, "");
  assert.deepEqual(Object.keys(calls[0].updates).sort(), [
    "questionIntake/submissions/tok/q_1",
    "questions/normal/q_1"
  ]);
  assert.equal(calls[0].updates["questionIntake/submissions/tok/q_1"].submittedAt, 1000);
  assert.equal(calls[0].updates["questions/normal/q_1"].uid, "q_1");
});

test("submitQuestionRecord: 失敗したら巻き戻しをせず、利用者向けのエラーにする", async () => {
  const { calls, ops } = createOps({ fail: true });
  await assert.rejects(
    submitQuestionRecord({ ...baseParams(), databaseOps: ops }),
    /リンクの有効期限/
  );
  assert.equal(calls.length, 1);
});

test("submitQuestionRecord: ref と update が無ければエラー", async () => {
  await assert.rejects(
    submitQuestionRecord({ ...baseParams(), databaseOps: { ref: () => ({}) } }),
    /ref\/update/
  );
});
