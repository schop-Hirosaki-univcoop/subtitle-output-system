import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { findLeftovers, formatFindings } from "../tools/rtdb/check-export.mjs";

const rules = JSON.parse(readFileSync(new URL("../firebase.rules.json", import.meta.url), "utf8")).rules;
const paths = (findings, kind) => findings.filter((f) => f.kind === kind).map((f) => f.path).sort();

test("名残の一覧：今の形だけのデータからは何も出ない", () => {
  const data = {
    render: { events: { ev: { activeSchedule: { eventId: "ev" }, s1: { nowShowing: { uid: "q1" }, state: { phase: "visible" } } } } },
    questionIntake: { tokens: { t1: { eventId: "ev", scheduleId: "s1", createdAt: 1 } }, schedules: { ev: { s1: { label: "1日目" } } } },
    questionStatus: { ev: { s1: { q1: { answered: true } } } },
    screens: { approved: { ev: { u1: true } } }
  };
  assert.deepEqual(findLeftovers(rules, data), []);
  assert.equal(formatFindings([]), "不要な可能性があるものは見つかりませんでした。");
});

test("名残の一覧：C-7 で消えるはずのものと、ルールに無いものを分けて出す", () => {
  const data = {
    oldRoot: { x: 1 },
    render: { events: { ev: { rotationAssignments: {}, s1: { nowShowing: { uid: "q1", name: "古い" } } } } },
    questionIntake: {
      tokens: { t1: { eventId: "ev", scheduleId: "s1", participantId: "" } },
      schedules: { ev: { s1: { label: "1日目", participantCount: 3 } } },
      submissionErrors: { e: 1 }
    },
    questionStatus: { ev: { q_flat: { answered: true } } },
    questions: { normal: { q1: { uid: "q1", participantName: "x" } } },
    screens: { approved: { olduid: true } },
    glIntake: { applications: { ev: { a1: { name: "n", studentId: "1" } } } }
  };
  const findings = findLeftovers(rules, data);
  assert.deepEqual(paths(findings, "migrated"), [
    "glIntake/applications/ev/a1/studentId",
    "questionIntake/schedules/ev/s1/participantCount",
    "questionIntake/submissionErrors",
    "questionIntake/tokens/t1/participantId",
    "questionStatus/ev/q_flat/answered",
    "render/events/ev/rotationAssignments",
    "render/events/ev/s1/nowShowing/name",
    "screens/approved/olduid"
  ]);
  assert.deepEqual(paths(findings, "unknown"), ["oldRoot", "questions/normal/q1/participantName"]);
  assert.match(formatFindings(findings), /■ ルールに無いもの：今のルールでは書けない場所・項目（2件）/);
});
