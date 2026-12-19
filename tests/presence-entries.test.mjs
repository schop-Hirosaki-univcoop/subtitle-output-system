import { test } from "node:test";
import assert from "node:assert/strict";

import {
  findScheduleByIdOrAlias,
  extractScheduleIdFromKey,
  normalizeOperatorPresence,
  findAssignedSchedule,
  collectOwnHostSessions,
  chooseHostSessionId,
  buildHostPresence
} from "../src/lib/presence-entries.js";

const SCHEDULES = [
  { id: "s1", label: "1日目", startAt: "2026-12-19T10:00", endAt: "2026-12-19T12:00" },
  { id: "s2", label: "2日目" }
];

test("日程は ID・scheduleKey から探せる", () => {
  assert.equal(findScheduleByIdOrAlias(SCHEDULES, "s2")?.label, "2日目");
  assert.equal(findScheduleByIdOrAlias(SCHEDULES, "x"), null);
  assert.equal(extractScheduleIdFromKey(SCHEDULES, "e1::s1", "e1"), "s1");
  assert.equal(extractScheduleIdFromKey(SCHEDULES, "e1::session::abc", "e1"), "");
});

test("normalizeOperatorPresence は、名前順にし、日程の名前を一覧のものにし、自分の在席に印を付ける", () => {
  const entries = normalizeOperatorPresence(
    {
      a: { uid: "u2", displayName: "山田", scheduleId: "s1", scheduleLabel: "古い名前" },
      b: { uid: "u1", displayName: "佐藤", scheduleId: "s2" }
    },
    "e1",
    SCHEDULES,
    "u1"
  );
  assert.deepEqual(entries.map((entry) => entry.displayName), ["佐藤", "山田"]);
  assert.equal(entries[1].scheduleLabel, "1日目");
  assert.equal(entries[0].isSelf, true);
  assert.deepEqual(normalizeOperatorPresence(null, "e1", SCHEDULES, "u1"), []);
});

test("findAssignedSchedule は、自分の在席のうち、日程があっていちばん新しいものを選ぶ", () => {
  const entries = [
    { entryId: "a", uid: "u1", scheduleId: "s1", updatedAt: 1 },
    { entryId: "b", uid: "u1", scheduleId: "s2", updatedAt: 2 },
    { entryId: "c", uid: "u1", scheduleId: "", updatedAt: 3 },
    { entryId: "d", uid: "u2", scheduleId: "s1", updatedAt: 4 }
  ];
  assert.equal(findAssignedSchedule(entries, SCHEDULES, "u1", "e1")?.scheduleId, "s2");
  assert.equal(findAssignedSchedule(entries, SCHEDULES, "u3", "e1"), null);
});

test("自分の在席の sessionId は、データベースにあるものを使い直す", () => {
  const own = collectOwnHostSessions(
    {
      old: { uid: "u1", clientTimestamp: 1 },
      newer: { uid: "u1", sessionId: "newer", clientTimestamp: 5 },
      operator: { uid: "u1", source: "operator", clientTimestamp: 9 },
      other: { uid: "u2", clientTimestamp: 9 }
    },
    "u1"
  );
  assert.deepEqual(own.map((entry) => entry.sessionId), ["newer", "old"]);
  const create = () => "created";
  assert.equal(chooseHostSessionId({ previous: "old", stored: "newer", ownSessions: own, create }), "old");
  assert.equal(chooseHostSessionId({ previous: "gone", stored: "newer", ownSessions: own, create }), "newer");
  assert.equal(chooseHostSessionId({ previous: "", stored: "", ownSessions: own, create }), "newer");
  assert.equal(chooseHostSessionId({ previous: "", stored: "mine", ownSessions: [], create }), "mine");
  assert.equal(chooseHostSessionId({ previous: "", stored: "", ownSessions: [], create }), "created");
});

test("buildHostPresence は、イベントを確定していなければ書かず、日程は確定や進む途中に合わせて選ぶ", () => {
  const base = {
    user: { uid: "u1", email: "a@example.com", displayName: "佐藤" },
    event: { id: "e1", name: "春" },
    eventCommitted: true,
    schedules: SCHEDULES,
    selectedScheduleId: "s2",
    committedScheduleId: "",
    committedScheduleLabel: "",
    scheduleCommitted: false,
    pendingTarget: "",
    sessionId: "x"
  };
  assert.equal(buildHostPresence({ ...base, eventCommitted: false }), null);
  assert.equal(buildHostPresence({ ...base, user: null }), null);
  assert.equal(buildHostPresence(base).scheduleId, "");
  assert.equal(buildHostPresence(base).selectedScheduleLabel, "2日目");
  assert.equal(buildHostPresence({ ...base, pendingTarget: "operator" }).scheduleId, "s2");
  const committed = buildHostPresence({ ...base, committedScheduleId: "s1", committedScheduleLabel: "1日目" });
  assert.equal(committed.scheduleId, "s1");
  assert.equal(committed.scheduleLabel, "1日目");
  assert.equal(committed.scheduleKey, "e1::s1");
  const both = buildHostPresence({ ...base, selectedScheduleId: "s1", committedScheduleId: "s1", scheduleCommitted: true });
  assert.equal(both.scheduleId, "s1");
  assert.equal(both.source, "events");
});
