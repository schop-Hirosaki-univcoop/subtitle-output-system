// code.gs の migrateLegacyData_（古い形のデータを今の形に変える）を確かめる。
// 古いデータを以前の画面の読み方で読んだものと、変えたあとのデータを今の画面の読み方で読んだものが、同じになることを比べる。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// 比べる相手：古い形も読んでいた、以前の画面の読み方（写し）と、今の画面の読み方
import { parseFaculties, parseSchedules, getScheduleTeams, normalizeAssignmentSnapshot, getAssignmentForSchedule } from "./fixtures/legacy-readers.mjs";
import { normalizeFacultyList } from "../src/lib/gl-faculty-utils.js";
import * as current from "../src/lib/gl-utils.js";
import { parseSchedules as currentParseSchedules } from "../src/lib/gl-form-utils.js";

function loadGas() {
  const context = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(new URL("../code.gs", import.meta.url), "utf8"), context);
  return context;
}
const gas = loadGas();
const plan = (data) => JSON.parse(JSON.stringify(gas.planLegacyDataMigration_(data)));

/** updates（場所 → 値、null は削除）を、読んだデータ（data のキーごと）に当てる */
function apply(data, updates) {
  const next = JSON.parse(JSON.stringify(data));
  Object.entries(updates).forEach(([path, value]) => {
    const rootKey = Object.keys(next).sort((a, b) => b.length - a.length).find((key) => path === key || path.startsWith(`${key}/`));
    const parts = path.slice(rootKey.length).split("/").filter(Boolean);
    if (!parts.length) {
      next[rootKey] = value;
      return;
    }
    let node = (next[rootKey] ??= {});
    parts.slice(0, -1).forEach((part) => (node = node[part] ??= {}));
    if (value === null) delete node[parts.at(-1)];
    else node[parts.at(-1)] = value;
  });
  return next;
}

const stripNullChildren = (value) => JSON.parse(JSON.stringify(value, (key, v) => (key === "children" && v === null ? undefined : v)));

const legacyFaculties = [
  "教育学部",
  { name: "人文社会科学部", departments: ["文化創生課程", "社会経営課程"] },
  { faculty: "理工学部", departmentLabel: "学科", units: ["数物科学科", { name: "物質創成化学科", code: "chem" }] },
  {
    faculty: "医学部",
    unitTree: {
      name: "学科",
      items: { med: { name: "医学科", children: { label: "コース", options: ["基礎", "臨床"] } }, nurse: "保健学科" }
    }
  },
  { faculty: "農学生命科学部", hierarchy: { label: "学科", choices: [{ label: "生物学科", value: "bio" }] }, allowCustom: false },
  { faculty: "" },
  { faculty: "今の形", fallbackLabel: "学科", departmentLabel: "学科", unitTree: { label: "学科", placeholder: "学科を選択してください", allowCustom: false, options: [{ label: "A", value: "a" }] } }
];

const legacyData = () => ({
  glIntake: {
    facultyCatalog: { faculties: legacyFaculties, updatedAt: 1 },
    events: {
      ev1: {
        slug: "ev1",
        faculties: legacyFaculties,
        teams: ["1班", "2班", "2班"],
        scheduleTeams: { s1: ["A", "B"], s2: { teamCount: 3 } },
        scheduleSummary: [{ id: "s1", label: "1日目", date: "2026-01-10" }, { id: "s2", date: "2026-01-11" }],
        guidance: ""
      },
      ev2: {
        slug: "ev2",
        defaultTeams: ["X"],
        teams: ["X"],
        schedules: { s1: { id: "s1", label: "初日", date: "2026-02-01", glTeamCount: 2, teams: ["a"] } }
      }
    },
    applications: {
      ev1: { a1: { name: "弘前", studentId: "12345", shifts: { s1: true } }, a2: { name: "太郎" } }
    }
  },
  glAssignments: {
    ev1: {
      a1: { status: "team", teamId: "1班", updatedAt: 5, s2: { status: "absent", teamId: "", updatedAt: 6 } },
      a3: { teamId: "2班", schedules: { s1: { status: "team", teamId: "A", updatedAt: 7 } } },
      s1: { a2: { status: "team", teamId: "B", updatedAt: 8 }, a3: { status: "team", teamId: "今", updatedAt: 9 } }
    }
  },
  render: {
    events: {
      ev1: {
        activeSchedule: { scheduleId: "s1" },
        rotationAssignments: { x: 1 },
        s1: { nowShowing: { uid: "q1", name: "古い名前", question: "古い質問", sideTelopRight: "右の文" }, state: { phase: "visible" } },
        s2: { nowShowing: { name: "みかん", question: "質問です" } },
        s3: { nowShowing: { name: "消えた", question: "見つからない" } },
        s4: { nowShowing: { uid: "q9" } }
      }
    }
  },
  "questionIntake/schedules": {
    ev1: { s1: { label: "1日目", participantCount: 30, glTeamCount: 2, teams: ["a"] }, s2: { label: "2日目" }, s3: { label: "3日目" } }
  },
  "questionIntake/tokens": {
    t1: { eventId: "ev1", scheduleId: "s1", participantId: "", groupNumber: "", createdAt: 1 },
    t2: { eventId: "ev1", scheduleId: "s1", participantId: "p1", groupNumber: "3" }
  },
  "questionIntake/submissionErrors": { e1: { message: "x" } },
  questions: { normal: { q2: { name: "みかん", question: "質問です" } }, pickup: {} },
  "screens/approved": { olduid: true, ev1: { uid1: true } }
});

test("古い形の変換：学部は、以前の GL 応募フォームと同じ選択肢を、今の読み方（応募フォーム・管理画面で共通）で読める", () => {
  const data = legacyData();
  const next = apply(data, plan(data).updates);
  for (const faculties of [next.glIntake.facultyCatalog.faculties, next.glIntake.events.ev1.faculties]) {
    const admin = normalizeFacultyList(faculties);
    const form = parseFaculties(legacyFaculties);
    assert.deepEqual(admin.map((f) => f.faculty), form.map((f) => f.faculty));
    admin.forEach((f, i) => assert.deepEqual(stripNullChildren(f.unitTree ?? null), stripNullChildren(form[i].unitTree)));
  }
  // 名前の無い学部は、どの画面も読まないので除く
  assert.equal(next.glIntake.facultyCatalog.faculties.length, legacyFaculties.length - 1);
});

test("古い形の変換：GL の班と日程は、管理画面と応募フォームの読み方で同じになる", () => {
  const data = legacyData();
  const next = apply(data, plan(data).updates);
  for (const id of ["ev1", "ev2"]) {
    const before = data.glIntake.events[id];
    const after = next.glIntake.events[id];
    for (const scheduleId of ["", "s1", "s2", "s3"]) {
      assert.deepEqual(current.getScheduleTeams(after, scheduleId), getScheduleTeams(before, scheduleId), `${id} ${scheduleId}`);
    }
    const beforeSchedules = [before.schedules, before.scheduleSummary, before.scheduleOptions].map(parseSchedules).find((list) => list.length) || [];
    assert.deepEqual(currentParseSchedules(after.schedules), beforeSchedules);
    assert.equal(after.teams, undefined);
    assert.equal(after.scheduleSummary, undefined);
  }
  assert.deepEqual(next.glIntake.events.ev2.schedules, { s1: { id: "s1", label: "初日", date: "2026-02-01" } });
});

test("古い形の変換：GL の割り当ては、どの日程で読んでも同じになり、日程ごとの形だけになる", () => {
  const data = legacyData();
  const next = apply(data, plan(data).updates);
  const before = normalizeAssignmentSnapshot(data.glAssignments.ev1);
  const after = current.normalizeAssignmentSnapshot(next.glAssignments.ev1);
  for (const glId of ["a1", "a2", "a3"]) {
    for (const scheduleId of ["s1", "s2", "s3"]) {
      const expected = getAssignmentForSchedule(before, glId, scheduleId);
      const actual = current.getAssignmentForSchedule(after, glId, scheduleId);
      if (glId === "a3" && scheduleId === "s1") {
        // 日程ごとの今の形と古い形の両方があるときは、今の形を使う
        assert.equal(actual.teamId, "今");
        continue;
      }
      assert.deepEqual(actual, expected, `${glId} ${scheduleId}`);
    }
  }
  assert.deepEqual(Object.keys(next.glAssignments.ev1).sort(), ["s1", "s2", "s3"]);
});

test("古い形の変換：nowShowing は uid だけにする。uid の無いものは質問を探し、見つからなければ消す", () => {
  const data = legacyData();
  const next = apply(data, plan(data).updates);
  const ev = next.render.events.ev1;
  assert.deepEqual(ev.s1.nowShowing, { uid: "q1" });
  assert.deepEqual(ev.s1.sideTelops, { right: { items: ["右の文"], activeIndex: 0 } });
  assert.deepEqual(ev.s1.state, { phase: "visible" });
  assert.deepEqual(ev.s2.nowShowing, { uid: "q2" });
  assert.equal(ev.s3.nowShowing, undefined);
  assert.deepEqual(ev.s4.nowShowing, { uid: "q9" });
  assert.equal(ev.rotationAssignments, undefined);
  assert.deepEqual(ev.activeSchedule, { scheduleId: "s1" });
});

test("古い形の変換：名残を消す（日程の参加者数・班、リンクの空の参加者、送信エラー、学籍番号、古い承認）", () => {
  const data = legacyData();
  const { updates, summary } = plan(data);
  const next = apply(data, updates);
  assert.deepEqual(next["questionIntake/schedules"].ev1.s1, { label: "1日目" });
  assert.deepEqual(next["questionIntake/tokens"].t1, { eventId: "ev1", scheduleId: "s1", createdAt: 1 });
  assert.deepEqual(next["questionIntake/tokens"].t2, data["questionIntake/tokens"].t2);
  assert.equal(next["questionIntake/submissionErrors"], null);
  assert.deepEqual(next.glIntake.applications.ev1.a1, { name: "弘前", shifts: { s1: true } });
  assert.deepEqual(next["screens/approved"], { ev1: { uid1: true } });
  assert.deepEqual(summary, {
    convertedFaculties: 2,
    convertedGlConfigs: 2,
    convertedGlAssignments: 2,
    convertedNowShowing: 2,
    clearedNowShowing: 1,
    removedRotationAssignments: 1,
    removedScheduleFields: 3,
    removedTokenFields: 2,
    removedSubmissionErrors: 1,
    removedStudentIds: 1,
    removedOldApprovals: 1
  });
});

test("古い形の変換：2回目は何も変えない。今の形だけのデータも変えない", () => {
  const data = legacyData();
  const next = apply(data, plan(data).updates);
  assert.deepEqual(plan(next).updates, {});
});

test("古い形の変換：学部・研究科の種別（kind）は今の形なので、消さずに残す", () => {
  const data = legacyData();
  const current = [
    { faculty: "理工学研究科", kind: "master", fallbackLabel: "専攻", departmentLabel: "専攻" },
    { faculty: "教育学部", kind: "undergraduate", fallbackLabel: "学科", departmentLabel: "学科" }
  ];
  data.glIntake.facultyCatalog.faculties = current;
  const updates = plan(data).updates;
  assert.equal(updates["glIntake/facultyCatalog/faculties"], undefined, "今の形の一覧は書き換えない");
});
