import { test } from "node:test";
import assert from "node:assert/strict";

import { buildEventList } from "../src/lib/event-list.js";

test("buildEventList は、イベントを作った順、日程を始まる順に並べ、日程の数を数える", () => {
  const list = buildEventList(
    {
      b: { name: "秋", createdAt: 2 },
      a: { name: "春", createdAt: 1 },
      c: { createdAt: 3 }
    },
    {
      a: {
        s2: { label: "2日目", startAt: "2026-04-02T10:00" },
        s1: { label: "1日目", startAt: "2026-04-01T10:00", recruitGl: false }
      }
    }
  );
  assert.deepEqual(list.map((event) => event.id), ["a", "b", "c"]);
  assert.equal(list[2].name, "c");
  assert.equal(list[0].scheduleCount, 2);
  assert.deepEqual(list[0].schedules.map((schedule) => schedule.id), ["s1", "s2"]);
  assert.equal(list[0].schedules[0].recruitGl, false);
  assert.equal(list[0].schedules[1].recruitGl, true);
  assert.deepEqual(list[1].schedules, []);
});

test("buildEventList は、データが無くても空の一覧を返す", () => {
  assert.deepEqual(buildEventList(null, null), []);
});
