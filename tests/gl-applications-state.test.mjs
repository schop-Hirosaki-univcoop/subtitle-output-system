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

const columnOf = (section, key) => section.columns.find((column) => column.key === key);

test("日程別：応募者を、割り当てに合う列（班・未割当・欠席・参加不可）に入れる", () => {
  const { board } = computeGlApplications({ ...base, view: "schedule" });
  const [day1, day2] = board.sections;
  assert.deepEqual(columnOf(day1, "team:1班").entries.map((entry) => entry.glId), ["a"]);
  assert.deepEqual(columnOf(day1, "__unassigned").entries.map((entry) => entry.glId), ["b"]);
  assert.deepEqual(columnOf(day2, "__bucket_absent").entries.map((entry) => entry.glId), ["b"]);
  assert.deepEqual(columnOf(day2, "__bucket_unavailable").entries.map((entry) => entry.glId), ["a"], "出られない日は参加不可の列");
  assert.equal(day1.count, 3);
  assert.equal(board.visibleCount, 6);
  const entry = columnOf(day1, "team:1班").entries[0];
  assert.equal(entry.status, "team");
  assert.equal(entry.teamId, "1班");
  assert.equal(entry.applicant.gradeVariant, "year2");
});

test("日程別：内部スタッフは、割り当てが無ければ役割の列に入る（設定に無い班の列を足す）", () => {
  const { board } = computeGlApplications({ ...base, view: "schedule" });
  assert.deepEqual(columnOf(board.sections[0], "team:司会").entries.map((entry) => entry.glId), ["c"]);
});

test("絞り込み：区分・役割・表示で絞り、どの日程にも合わない人は出さない", () => {
  const internal = computeGlApplications({ ...base, view: "applicant", sourceFilter: "internal" });
  assert.deepEqual(internal.matrix.rows.map((row) => row.applicant.id), ["c"]);
  const role = computeGlApplications({ ...base, view: "applicant", roleFilter: "司会" });
  assert.deepEqual(role.matrix.rows.map((row) => row.applicant.id), ["c"]);
  const absent = computeGlApplications({ ...base, view: "applicant", bucketFilter: "absent" });
  assert.deepEqual(absent.matrix.rows.map((row) => row.applicant.id), ["b"]);
  assert.deepEqual(absent.matrix.rows[0].cells.map((cell) => cell.matches), [false, true]);
});

test("応募者別：日程ごとに回答と班割当の選択肢を出す", () => {
  const { matrix, board } = computeGlApplications({ ...base, view: "applicant" });
  assert.deepEqual(matrix.schedules.map((schedule) => schedule.title), ["1日目", "2日目"]);
  const rowA = matrix.rows.find((row) => row.applicant.id === "a");
  assert.equal(rowA.cells[0].responseText, "参加可能");
  assert.equal(rowA.cells[1].responseText, "参加不可");
  assert.equal(rowA.cells[0].value, "1班");
  assert.deepEqual(
    rowA.cells[0].options.map((option) => option.value),
    ["", "1班", "2班", "__unavailable", "__absent", "__staff"]
  );
  assert.equal(board.sections.length, 0, "表示していない日程別は作らない");
});

test("該当なし：表示している見え方で判定する", () => {
  const none = computeGlApplications({ ...base, applications: [], view: "schedule" });
  assert.equal(isGlApplicationsEmpty({ view: "schedule", ...none }), true);
  const some = computeGlApplications({ ...base, view: "applicant" });
  assert.equal(isGlApplicationsEmpty({ view: "applicant", ...some }), false);
});

test("列の決め方と「表示」の絞り込み", () => {
  assert.equal(resolveAssignmentBucket("", true), "__unassigned");
  assert.equal(resolveAssignmentBucket("", false), "__bucket_unavailable");
  assert.equal(resolveAssignmentBucket("3班", true), "team:3班");
  assert.equal(createBucketMatcher("assigned")("team:3班"), true);
  assert.equal(createBucketMatcher("assigned")("__unassigned"), false);
  assert.equal(createBucketMatcher("all")("anything"), true);
});
