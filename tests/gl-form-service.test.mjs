import { test } from "node:test";
import assert from "node:assert/strict";

import { loadGlFormContext, submitGlApplication } from "../scripts/gl-form/gl-form-service.js";

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 10, 3, 0, 0);

function fakeOps(data, { failPaths = [] } = {}) {
  const reads = [];
  const lookup = (path) => path.split("/").reduce((node, key) => (node == null ? node : node[key]), data);
  return {
    reads,
    ops: {
      ref: (_db, path) => ({ path }),
      get: async ({ path }) => {
        reads.push(path);
        if (failPaths.includes(path)) {
          throw new Error("denied");
        }
        const value = lookup(path);
        return { exists: () => value !== undefined && value !== null, val: () => value ?? null };
      }
    }
  };
}

const quietLogger = { warn() {}, error() {} };

function baseData(config = {}) {
  return {
    glIntake: {
      slugIndex: { open: "ev" },
      events: {
        ev: {
          eventId: "ev",
          startAt: NOW - HOUR,
          endAt: NOW + HOUR,
          faculties: [{ faculty: "人文社会科学部" }],
          schedules: { s1: { id: "s1", label: "1日目", date: "2026-01-20" } },
          ...config
        }
      }
    },
    questionIntake: {
      events: { ev: { name: "テストイベント" } },
      schedules: { ev: { s1: { recruitGl: false } } }
    }
  };
}

test("loadGlFormContext: 受付期間内なら、イベント名・学部・日程をそろえて返す", async () => {
  const { ops } = fakeOps(baseData());
  const context = await loadGlFormContext({ database: {}, slug: " open ", ops, now: NOW, logger: quietLogger });
  assert.equal(context.status, "ready");
  assert.equal(context.slug, "open");
  assert.equal(context.eventId, "ev");
  assert.equal(context.eventName, "テストイベント");
  assert.equal(context.faculties.length, 1);
  assert.equal(context.schedules.length, 1);
  assert.equal(context.schedules[0].recruitGl, false);
});

test("loadGlFormContext: リンクが無い・無効・受付期間外のときは、理由と案内を返す", async () => {
  const { ops } = fakeOps(baseData());
  assert.equal((await loadGlFormContext({ database: {}, slug: "", ops, now: NOW })).status, "missing-link");
  assert.equal((await loadGlFormContext({ database: {}, slug: "nope", ops, now: NOW })).status, "invalid-link");

  const before = await loadGlFormContext({ database: {}, slug: "open", ops: fakeOps(baseData({ startAt: NOW + HOUR })).ops, now: NOW });
  assert.equal(before.status, "not-started");
  assert.match(before.message, /募集開始前/);

  const after = await loadGlFormContext({ database: {}, slug: "open", ops: fakeOps(baseData({ endAt: NOW - HOUR })).ops, now: NOW });
  assert.equal(after.status, "ended");
});

test("loadGlFormContext: 受付期間外なら、学部や日程は読みに行かない", async () => {
  const { ops, reads } = fakeOps(baseData({ endAt: NOW - HOUR }));
  await loadGlFormContext({ database: {}, slug: "open", ops, now: NOW });
  assert.deepEqual(reads, ["glIntake/slugIndex/open", "glIntake/events/ev"]);
});

test("loadGlFormContext: 学部の一覧・日程・イベント名が読めなくても、既定値でフォームを出す", async () => {
  const { ops } = fakeOps(baseData(), {
    failPaths: ["glIntake/facultyCatalog", "questionIntake/schedules/ev", "questionIntake/events/ev"]
  });
  const context = await loadGlFormContext({ database: {}, slug: "open", ops, now: NOW, logger: quietLogger });
  assert.equal(context.status, "ready");
  assert.equal(context.eventName, "ev");
  assert.equal(context.faculties.length, 1);
  // 日程ごとの GL 募集の有無が読めないときは、募集する（parseSchedules の既定値）
  assert.equal(context.schedules[0].recruitGl, true);
});

test("submitGlApplication: イベントの応募の下に、自動のIDで保存する", async () => {
  const writes = [];
  const ops = {
    ref: (_db, path) => ({ path }),
    push: (parent) => ({ path: `${parent.path}/auto-1`, key: "auto-1" }),
    set: async (target, value) => writes.push([target.path, value])
  };
  const key = await submitGlApplication({ database: {}, eventId: " ev ", payload: { name: "A" }, ops });
  assert.equal(key, "auto-1");
  assert.deepEqual(writes, [["glIntake/applications/ev/auto-1", { name: "A" }]]);
  await assert.rejects(submitGlApplication({ database: {}, eventId: "", payload: {}, ops }), /イベント情報/);
});
