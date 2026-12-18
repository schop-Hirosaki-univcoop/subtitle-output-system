// Firebase Realtime Database のルール（firebase.rules.json）のテスト。
// エミュレータ上で動かす: npm run test:rules（Java 25 以上が必要）
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";
import { ref, get, set, update } from "firebase/database";

import { buildSubmissionPayload, submitQuestionRecord } from "../../scripts/question-form/submission-service.js";
import { buildEventCleanupUpdates, buildScheduleCleanupUpdates } from "../../scripts/events/panels/event-cleanup.js";

const NOW = Date.now();
const HOUR = 60 * 60 * 1000;

/** @type {import("@firebase/rules-unit-testing").RulesTestEnvironment} */
let env;

const SEED = {
  admins: { admin1: true },
  screens: { approved: { display1: true } },
  questionIntake: {
    events: { ev: { name: "テストイベント" } },
    tokens: {
      "tok-valid": { eventId: "ev", scheduleId: "s1", participantId: "", groupNumber: "" },
      "tok-revoked": { eventId: "ev", scheduleId: "s1", participantId: "", groupNumber: "", revoked: true },
      "tok-expired": { eventId: "ev", scheduleId: "s1", participantId: "", groupNumber: "", expiresAt: NOW - HOUR }
    }
  },
  questions: {
    normal: {
      q0: { uid: "q0", token: "tok-valid", name: "既存", question: "既存の質問", type: "normal" }
    }
  },
  glIntake: {
    events: {
      "ev-open": { eventId: "ev-open", slug: "open", startAt: NOW - HOUR, endAt: NOW + HOUR },
      "ev-before": { eventId: "ev-before", slug: "before", startAt: NOW + HOUR },
      "ev-after": { eventId: "ev-after", slug: "after", endAt: NOW - HOUR },
      "ev-legacy": { eventId: "ev-legacy", slug: "legacy" }
    }
  }
};

// 利用者の種類ごとの接続
const asGuest = () => env.unauthenticatedContext().database();
const asAdmin = () =>
  env.authenticatedContext("admin1", { email: "admin@example.com", firebase: { sign_in_provider: "google.com" } }).database();
const asGoogleUser = () =>
  env.authenticatedContext("user1", { email: "user@example.com", firebase: { sign_in_provider: "google.com" } }).database();
const asApprovedDisplay = () =>
  env.authenticatedContext("display1", { firebase: { sign_in_provider: "anonymous" } }).database();
const asUnapprovedDisplay = () =>
  env.authenticatedContext("display2", { firebase: { sign_in_provider: "anonymous" } }).database();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-subtitle",
    database: { rules: readFileSync(new URL("../../firebase.rules.json", import.meta.url), "utf8") }
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database()), SEED);
  });
});

// ---------------------------------------------------------------------------
// 質問フォーム（ログインしていない参加者）
// ---------------------------------------------------------------------------

function buildFormSubmission(token, { radioName = "ラジオネーム", question = "質問です" } = {}) {
  return buildSubmissionPayload({
    token,
    formData: { radioName, question, questionLength: question.length, genre: "その他" },
    snapshot: {},
    metadataCollector: () => ({ timestamp: NOW, language: "ja", userAgent: "test", referrer: "", origin: "https://example.com" })
  });
}

function submitAsGuest(token, options) {
  const { token: normalizedToken, submission } = buildFormSubmission(token, options);
  return submitQuestionRecord({
    database: asGuest(),
    controller: new AbortController(),
    token: normalizedToken,
    submission,
    context: { eventId: "ev" },
    uidGenerator: () => `q-${Math.random().toString(36).slice(2)}`,
    databaseOps: { ref, update }
  });
}

// 質問フォームの送信処理は、権限エラーを利用者向けのエラーに包み直す（元のエラーは cause に入る）
async function assertSubmissionDenied(promise) {
  await assert.rejects(promise, (error) => {
    assert.match(String(error?.cause?.code || error?.cause?.message || ""), /PERMISSION_DENIED|permission_denied/i);
    return true;
  });
}

test("質問フォーム: 有効なリンクからは、受付記録と質問を書き込める", async () => {
  await assertSucceeds(submitAsGuest("tok-valid"));
});

test("質問フォーム: 無効化・期限切れ・存在しないリンクからは書き込めない", async () => {
  await assertSubmissionDenied(submitAsGuest("tok-revoked"));
  await assertSubmissionDenied(submitAsGuest("tok-expired"));
  await assertSubmissionDenied(submitAsGuest("tok-unknown"));
});

test("質問フォーム: 既存の質問は上書きできない", async () => {
  await assertFails(
    set(ref(asGuest(), "questions/normal/q0"), {
      uid: "q0",
      token: "tok-valid",
      name: "上書き",
      question: "上書き",
      type: "normal"
    })
  );
});

test("質問: ログインしていない人とオペレーターでない人は読めない。オペレーターは読める", async () => {
  await assertFails(get(ref(asGuest(), "questions/normal/q0")));
  await assertFails(get(ref(asGoogleUser(), "questions/normal/q0")));
  await assertSucceeds(get(ref(asAdmin(), "questions/normal/q0")));
});

// ---------------------------------------------------------------------------
// 質問の状態・表示（オペレーターと承認済みディスプレイ）
// ---------------------------------------------------------------------------

const statusPath = "questionStatus/ev/s1/q0";
const statusValue = () => ({ answered: true, selecting: false, updatedAt: NOW });

test("質問の状態: オペレーターと承認済みディスプレイは書ける", async () => {
  await assertSucceeds(set(ref(asAdmin(), statusPath), statusValue()));
  await assertSucceeds(set(ref(asApprovedDisplay(), statusPath), statusValue()));
});

test("質問の状態: ログインしていない人・オペレーターでない人・未承認のディスプレイは書けない", async () => {
  await assertFails(set(ref(asGuest(), statusPath), statusValue()));
  await assertFails(set(ref(asGoogleUser(), statusPath), statusValue()));
  await assertFails(set(ref(asUnapprovedDisplay(), statusPath), statusValue()));
});

const nowShowingPath = "render/events/ev/s1/nowShowing";

test("表示中の質問: オペレーターは書ける。オペレーターでない人と未承認のディスプレイは書けない", async () => {
  await assertSucceeds(update(ref(asAdmin(), nowShowingPath), { uid: "q0" }));
  await assertFails(update(ref(asGoogleUser(), nowShowingPath), { uid: "q0" }));
  await assertFails(update(ref(asUnapprovedDisplay(), nowShowingPath), { uid: "q0" }));
});

test("ディスプレイの承認: 誰もクライアントから書き込めない（GAS だけが書く）", async () => {
  await assertFails(set(ref(asUnapprovedDisplay(), "screens/approved/display2"), true));
  await assertFails(set(ref(asAdmin(), "screens/approved/display2"), true));
});

// ---------------------------------------------------------------------------
// GL 応募フォーム（ログインしていない応募者）
// ---------------------------------------------------------------------------

function glApplication(eventId, overrides = {}) {
  return {
    name: "応募 太郎",
    email: "applicant@example.com",
    faculty: "人文社会科学部",
    department: "文化創生課程",
    shifts: { s1: true },
    eventId,
    slug: eventId,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  };
}

test("GL 応募: 受付期間内なら書き込める（期間を設定していないイベントも書き込める）", async () => {
  await assertSucceeds(set(ref(asGuest(), "glIntake/applications/ev-open/a1"), glApplication("ev-open")));
  await assertSucceeds(set(ref(asGuest(), "glIntake/applications/ev-legacy/a1"), glApplication("ev-legacy")));
});

test("GL 応募: 受付期間の前と後は書き込めない。オペレーターはいつでも書ける", async () => {
  await assertFails(set(ref(asGuest(), "glIntake/applications/ev-before/a1"), glApplication("ev-before")));
  await assertFails(set(ref(asGuest(), "glIntake/applications/ev-after/a1"), glApplication("ev-after")));
  await assertSucceeds(set(ref(asAdmin(), "glIntake/applications/ev-after/a1"), glApplication("ev-after")));
});

test("GL 応募: メールアドレスの形が正しくなければ書き込めない", async () => {
  for (const email of ["no-at-mark", "a b@example.com", "a@example", "@example.com"]) {
    await assertFails(set(ref(asGuest(), "glIntake/applications/ev-open/bad"), glApplication("ev-open", { email })));
  }
});

test("GL 応募: 送信済みの応募は書き換えられない", async () => {
  const path = "glIntake/applications/ev-open/a1";
  await assertSucceeds(set(ref(asGuest(), path), glApplication("ev-open")));
  await assertFails(set(ref(asGuest(), path), glApplication("ev-open", { name: "書き換え" })));
});

test("GL 募集設定: 受付期間は数値で保存する（文字列は拒否）", async () => {
  const base = { eventId: "ev-open", slug: "open" };
  await assertSucceeds(set(ref(asAdmin(), "glIntake/events/ev-open"), { ...base, startAt: NOW, endAt: NOW + HOUR }));
  await assertFails(set(ref(asAdmin(), "glIntake/events/ev-open"), { ...base, startAt: "2026-12-18T10:00" }));
  await assertFails(set(ref(asGoogleUser(), "glIntake/events/ev-open"), { ...base, startAt: NOW }));
});

// ---------------------------------------------------------------------------
// イベント・日程の削除（オペレーター）。後片付けの削除パスが、ルールで拒否されないこと
// ---------------------------------------------------------------------------

async function seedEventData() {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.database();
    await update(ref(db), {
      "render/events/ev/s1/nowShowing": { uid: "q0" },
      "render/events/ev/activeSchedule": { eventId: "ev", scheduleId: "s1", scheduleKey: "ev::s1", mode: "locked" },
      "render/events/ev/sessions/display1": { uid: "display1", sessionId: "x", status: "active", startedAt: NOW, lastSeenAt: NOW, expiresAt: NOW + HOUR },
      "questionStatus/ev/s1/q0": { answered: false, selecting: true, updatedAt: NOW },
      "glAssignments/ev/s1/g1": { status: "assigned", teamId: "1", updatedAt: NOW },
      "glIntake/events/ev": { eventId: "ev", slug: "ev", schedules: { s1: { id: "s1", label: "1日目", date: "" } } },
      "glIntake/slugIndex/ev": "ev",
      "glIntake/applications/ev/a1": glApplication("ev"),
      "questionIntake/submissions/tok-valid/q0": { radioName: "既存", question: "既存の質問", questionLength: 5, genre: "その他", formVersion: "1", submittedAt: NOW }
    });
  });
}

test("日程の削除: オペレーターは、日程に紐づくデータをまとめて削除できる", async () => {
  await seedEventData();
  const updates = buildScheduleCleanupUpdates({
    eventId: "ev",
    scheduleId: "s1",
    activeSchedule: { scheduleId: "s1" },
    glAssignments: { g1: {} },
    questionTokens: ["tok-valid"],
    normalQuestions: SEED.questions.normal
  });
  await assertSucceeds(update(ref(asAdmin()), updates));
  await assertFails(update(ref(asGoogleUser()), updates));
});

test("イベントの削除: オペレーターは、イベントに紐づくデータをまとめて削除できる", async () => {
  await seedEventData();
  const updates = buildEventCleanupUpdates({
    eventId: "ev",
    glConfig: { slug: "ev" },
    glApplications: { a1: {} },
    glAssignments: { s1: { g1: {} } },
    renderBranch: { s1: {}, activeSchedule: {}, sessions: { display1: {} } },
    questionTokens: ["tok-valid"],
    normalQuestions: SEED.questions.normal
  });
  await assertSucceeds(update(ref(asAdmin()), updates));
  await assertFails(update(ref(asGoogleUser()), updates));
});
