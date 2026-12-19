import { test } from "node:test";
import assert from "node:assert/strict";

import {
  emptyConfigForm,
  overrideTeamCount,
  configFormFromConfig,
  scheduleTeamNote,
  validateConfigForm,
  scheduleTeamInputId
} from "../src/events/gl-config-state.js";

test("configFormFromConfig は設定が無ければ空のフォームにする", () => {
  assert.deepEqual(configFormFromConfig(null), emptyConfigForm());
});

test("configFormFromConfig は班の数と日程ごとの班の数を文字列にする", () => {
  const form = configFormFromConfig({
    startAt: 0,
    endAt: "",
    defaultTeams: ["1班", "2班", "3班"],
    scheduleTeams: {
      sch_a: { teams: [], teamCount: 0 },
      sch_b: { teams: ["1班", "2班"] }
    }
  });
  assert.equal(form.teamCount, "3");
  assert.deepEqual(form.scheduleTeams, { sch_a: "0", sch_b: "2" });
  assert.equal(form.startAt, "");
});

test("configFormFromConfig は班が無ければ班の数を空欄にする", () => {
  assert.equal(configFormFromConfig({ defaultTeams: [] }).teamCount, "");
});

test("overrideTeamCount は teamCount を優先し、無ければ班の一覧から数える", () => {
  assert.equal(overrideTeamCount({ teamCount: 4, teams: ["1班"] }), 4);
  assert.equal(overrideTeamCount({ teams: ["1班", "2班"] }), 2);
  assert.equal(overrideTeamCount(null), null);
  assert.equal(overrideTeamCount({ teamCount: 999 }), 50);
});

test("scheduleTeamNote は入力・既定の数に合わせて文を変える", () => {
  assert.equal(scheduleTeamNote("3", 5), "3班を自動生成します。");
  assert.equal(scheduleTeamNote(0, 5), "この日程では班を作成しません。");
  assert.equal(scheduleTeamNote("", 5), "未入力の場合は5班で自動生成されます。");
  assert.equal(scheduleTeamNote(undefined, 0), "未入力の場合は班を作成しません。");
  assert.equal(scheduleTeamNote("abc", 2), "未入力の場合は2班で自動生成されます。");
});

test("validateConfigForm は終了が開始より前なら止める", () => {
  const result = validateConfigForm({
    ...emptyConfigForm(),
    startAt: "2027-01-10T10:00",
    endAt: "2027-01-09T10:00"
  });
  assert.equal(result.focus, "gl-period-end");
  assert.match(result.error, /終了日時/);
});

test("validateConfigForm は班の数が正しくなければ止める", () => {
  assert.equal(validateConfigForm({ ...emptyConfigForm(), teamCount: "51" }).focus, "gl-team-count");
  assert.equal(validateConfigForm({ ...emptyConfigForm(), teamCount: "-1" }).focus, "gl-team-count");
});

test("validateConfigForm は日程ごとの班の数を確かめ、空欄の日程は入れない", () => {
  const bad = validateConfigForm({ ...emptyConfigForm(), scheduleTeams: { a: "2", b: "x" } }, ["a", "b"]);
  assert.equal(bad.focus, scheduleTeamInputId("b"));

  const ok = validateConfigForm(
    { startAt: "2027-01-09T10:00", endAt: "", teamCount: 6, scheduleTeams: { a: 2, b: "", c: "9" } },
    ["a", "b"]
  );
  assert.equal(ok.error, undefined);
  assert.equal(ok.teamCount, 6);
  assert.equal(ok.endAt, null);
  assert.equal(typeof ok.startAt, "number");
  assert.deepEqual(ok.scheduleCounts, { a: 2 });
});
