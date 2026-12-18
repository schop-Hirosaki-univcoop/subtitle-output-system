import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStaffPrintGroups, GL_STAFF_PRINT_LABEL } from "../scripts/events/panels/gl-utils.js";

test("班と運営待機の人だけを、学部ごとにまとめる", () => {
  const groups = buildStaffPrintGroups([
    { id: "a", assignment: { status: "team", teamId: "3" }, name: "佐藤", faculty: "理工", grade: "2" },
    { id: "b", assignment: { status: "staff" }, name: "鈴木", faculty: "人文", grade: "1" },
    { id: "c", assignment: { status: "absent" }, name: "田中", faculty: "理工" },
    { id: "d", assignment: { status: "unavailable" }, name: "高橋", faculty: "理工" },
    { id: "e", assignment: null, name: "伊藤", faculty: "理工" },
    { id: "f", assignment: { status: "team", teamId: "1" }, name: "加藤", faculty: "理工", grade: "1" },
    { id: "g", assignment: { status: "team", teamId: "2" }, name: "渡辺" }
  ]);
  assert.deepEqual(groups.map((g) => g.faculty), ["人文", "理工", "学部未設定"]);
  assert.deepEqual(groups[1].members.map((m) => m.id), ["f", "a"]);
  assert.equal(groups[0].members[0].assignment, GL_STAFF_PRINT_LABEL);
  assert.equal(groups[1].members[1].assignment, "3");
});

test("空の入力", () => {
  assert.deepEqual(buildStaffPrintGroups([]), []);
  assert.deepEqual(buildStaffPrintGroups(null), []);
});
