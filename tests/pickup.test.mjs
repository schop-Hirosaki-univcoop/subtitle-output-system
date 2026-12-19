import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizePickupFilter,
  buildPickupEntries,
  filterPickupEntries,
  createPickupRecord,
  pickupLogDetails,
  pickupStatusScheduleIds
} from "../src/lib/pickup.js";

test("Pick Up の一覧：質問の無いものは除き、新しく更新した順", () => {
  const entries = buildPickupEntries({
    a: { question: "古い", genre: "学び", ts: 1 },
    b: { question: "新しい", genre: "", updatedAt: 5 },
    c: { question: "  " }
  });
  assert.deepEqual(entries.map((entry) => entry.uid), ["b", "a"]);
  assert.equal(entries[1].genre, "学び");
  assert.equal(entries[0].genre, "その他");
  assert.equal(entries[0].raw.uid, "b");
  assert.deepEqual(buildPickupEntries(null), []);
});

test("ジャンルの絞り込み（空・all はすべて）", () => {
  const entries = buildPickupEntries({ a: { question: "x", genre: "学び" }, b: { question: "y", genre: "暮らし" } });
  assert.equal(normalizePickupFilter(""), "all");
  assert.equal(normalizePickupFilter("ALL"), "all");
  assert.equal(filterPickupEntries(entries, "all").length, 2);
  assert.deepEqual(filterPickupEntries(entries, "学び").map((entry) => entry.uid), ["a"]);
});

test("保存する形：決まった欄だけを残し、作ったときの ts は残す", () => {
  const record = createPickupRecord("u", "質問", "学び", { ts: 1, extra: "x", name: "" }, 9);
  assert.deepEqual(record, { uid: "u", question: "質問", genre: "学び", pickup: true, type: "pickup", name: "Pick Up Question", ts: 1, updatedAt: 9 });
  assert.equal(createPickupRecord("u", "q", "g", null, 9).ts, 9);
});

test("操作ログの文は質問を40字まで", () => {
  assert.equal(pickupLogDetails("u", "a".repeat(41), "学び"), `UID: u, Genre: 学び, Q: ${"a".repeat(40)}…`);
  assert.equal(pickupLogDetails("u", "", ""), "UID: u, Genre: その他, Q: —");
});

test("消すときは、日程の下にその Pick Up の状態がある日程だけ", () => {
  const status = {
    s1: { p1: { answered: true }, q1: { answered: false } },
    s2: { q1: { answered: false } },
    p1: { answered: false, selecting: false }
  };
  assert.deepEqual(pickupStatusScheduleIds(status, "p1"), ["s1"]);
  assert.deepEqual(pickupStatusScheduleIds(null, "p1"), []);
});
