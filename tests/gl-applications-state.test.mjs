import { test } from "node:test";
import assert from "node:assert/strict";

import {
  computeGlApplications,
  createBucketMatcher,
  resolveAssignmentBucket,
  isGlApplicationsEmpty
} from "../src/events/gl-applications-state.js";

const schedules = [
  { id: "s1", label: "1日目", date: "2026-12-18" },
  { id: "s2", label: "2日目", date: "2026-12-19" }
];
const config = { defaultTeams: ["1班", "2班"], scheduleTeams: {} };
const applications = [
  { id: "a", name: "青森 太郎", grade: "2年", sourceType: "external", shifts: { s1: true, s2: false } },
  { id: "b", name: "弘前 花子", sourceType: "external", shifts: { s1: true, s2: true } },
  { id: "c", name: "内部 次郎", sourceType: "internal", role: "司会", shifts: { s1: true, s2: true } }
];
const assignments = { "a:s1": { status: "team", teamId: "1班" }, "b:s2": { status: "absent" } };
const getAssignment = (glId, scheduleId) => assignments[`${glId}:${scheduleId}`] || null;
const base = { schedules, applications, getAssignment, config };

test("絞り込み：区分・役割・表示で絞り、どの日程にも合わない人は出さない", () => {
  const internal = computeGlApplications({ ...base, sourceFilter: "internal" });
  assert.deepEqual(internal.rows.map((row) => row.applicant.id), ["c"]);
  const role = computeGlApplications({ ...base, roleFilter: "司会" });
  assert.deepEqual(role.rows.map((row) => row.applicant.id), ["c"]);
  const absent = computeGlApplications({ ...base, bucketFilter: "absent" });
  assert.deepEqual(absent.rows.map((row) => row.applicant.id), ["b"]);
  assert.deepEqual(absent.rows[0].cells.map((cell) => cell.matches), [false, true]);
});

test("応募者ごとの表：日程ごとに回答と班割当の選択肢を出す", () => {
  const { schedules: columns, rows } = computeGlApplications(base);
  assert.deepEqual(columns.map((schedule) => schedule.title), ["1日目", "2日目"]);
  const rowA = rows.find((row) => row.applicant.id === "a");
  assert.equal(rowA.cells[0].responseText, "参加可能");
  assert.equal(rowA.cells[1].responseText, "参加不可");
  assert.equal(rowA.cells[0].value, "1班");
  assert.equal(rowA.applicant.gradeVariant, "year2");
  assert.deepEqual(
    rowA.cells[0].options.map((option) => option.value),
    ["", "1班", "2班", "__unavailable", "__absent", "__staff"]
  );
  // 内部スタッフは、割り当てが無ければ役割が入る
  assert.equal(rows.find((row) => row.applicant.id === "c").cells[0].value, "司会");
});

test("行の署名：その行の中身が変わったときだけ変わる（変わらない行は描き直さない）", () => {
  const before = computeGlApplications(base);
  const changed = { ...assignments, "b:s1": { status: "team", teamId: "2班", updatedAt: 1, updatedByName: "確認" } };
  const after = computeGlApplications({ ...base, getAssignment: (glId, scheduleId) => changed[`${glId}:${scheduleId}`] || null });
  const signature = (result, id) => result.rows.find((row) => row.applicant.id === id).signature;
  assert.equal(signature(before, "a"), signature(after, "a"));
  assert.equal(signature(before, "c"), signature(after, "c"));
  assert.notEqual(signature(before, "b"), signature(after, "b"));
});

test("該当なし：表の行が無いとき", () => {
  assert.equal(isGlApplicationsEmpty({ matrix: computeGlApplications({ ...base, applications: [] }) }), true);
  assert.equal(isGlApplicationsEmpty({ matrix: computeGlApplications(base) }), false);
});

test("列の決め方と「表示」の絞り込み", () => {
  assert.equal(resolveAssignmentBucket("", true), "__unassigned");
  assert.equal(resolveAssignmentBucket("", false), "__bucket_unavailable");
  assert.equal(resolveAssignmentBucket("3班", true), "team:3班");
  assert.equal(createBucketMatcher("assigned")("team:3班"), true);
  assert.equal(createBucketMatcher("assigned")("__unassigned"), false);
  assert.equal(createBucketMatcher("all")("anything"), true);
});
