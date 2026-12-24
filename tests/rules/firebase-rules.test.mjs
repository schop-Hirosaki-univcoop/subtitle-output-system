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
import { ref, get, set, update, query, orderByChild, equalTo } from "firebase/database";

import { buildSubmissionPayload, submitQuestionRecord } from "../../src/services/question-submission.js";
import {
  buildEventCleanupUpdates,
  buildScheduleCleanupUpdates,
  buildGlApplicationCleanupUpdates
} from "../../src/lib/event-cleanup.js";
import { normalizeAssignmentSnapshot } from "../../src/lib/gl-utils.js";

const NOW = Date.now();
const DISPLAY_KEY = "ev-display-key-000000000000000000000";
const HOUR = 60 * 60 * 1000;

/** @type {import("@firebase/rules-unit-testing").RulesTestEnvironment} */
let env;

const SEED = {
  admins: { admin1: true },
  // display1 はイベント ev で承認済み。displayOther は別のイベント ev2 でだけ承認済み
  screens: { approved: { ev: { display1: true }, ev2: { displayOther: true } } },
  displayKeys: { ev: DISPLAY_KEY, ev2: "ev2-display-key-00000000000000000000" },
  questionIntake: {
    events: { ev: { name: "テストイベント" } },
    tokens: {
      "tok-valid": { eventId: "ev", scheduleId: "s1" },
      "tok-revoked": { eventId: "ev", scheduleId: "s1", revoked: true },
      "tok-expired": { eventId: "ev", scheduleId: "s1", expiresAt: NOW - HOUR }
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
const asOtherEventDisplay = () =>
  env.authenticatedContext("displayOther", { firebase: { sign_in_provider: "anonymous" } }).database();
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

test("質問の状態: オペレーターは書ける", async () => {
  await assertSucceeds(set(ref(asAdmin(), statusPath), statusValue()));
});

test("質問の状態: ログインしていない人・オペレーターでない人・ディスプレイ（承認済みでも）は書けない", async () => {
  await assertFails(set(ref(asGuest(), statusPath), statusValue()));
  await assertFails(set(ref(asGoogleUser(), statusPath), statusValue()));
  await assertFails(set(ref(asUnapprovedDisplay(), statusPath), statusValue()));
  await assertFails(set(ref(asApprovedDisplay(), statusPath), statusValue()));
});

const nowShowingPath = "render/events/ev/s1/nowShowing";

test("表示中の質問・右サイドテロップ: オペレーターは書ける。オペレーターでない人とディスプレイ（承認済みでも）は書けない", async () => {
  await assertSucceeds(update(ref(asAdmin(), nowShowingPath), { uid: "q0" }));
  await assertFails(update(ref(asGoogleUser(), nowShowingPath), { uid: "q0" }));
  await assertFails(update(ref(asUnapprovedDisplay(), nowShowingPath), { uid: "q0" }));
  await assertFails(update(ref(asApprovedDisplay(), nowShowingPath), { uid: "q0" }));
  const sideTelop = { right: { items: ["文言"], activeIndex: 0 } };
  await assertSucceeds(set(ref(asAdmin(), "render/events/ev/s1/sideTelops"), sideTelop));
  await assertFails(set(ref(asApprovedDisplay(), "render/events/ev/s1/sideTelops"), sideTelop));
});

test("ディスプレイの承認: クライアントからは書けない（GAS だけが書く）。オペレーターはイベントの承認を消すことだけできる", async () => {
  await assertFails(set(ref(asUnapprovedDisplay(), "screens/approved/ev/display2"), true));
  await assertFails(set(ref(asAdmin(), "screens/approved/ev/display2"), true));
  await assertFails(set(ref(asApprovedDisplay(), "screens/approved/ev"), null));
  await assertSucceeds(set(ref(asAdmin(), "screens/approved/ev"), null));
});

// ---------------------------------------------------------------------------
// ディスプレイの合言葉（表示URLの key）とイベントごとの承認
// ---------------------------------------------------------------------------

const displaySession = (uid, extra = {}) => ({
  uid,
  sessionId: "sess",
  status: "active",
  startedAt: NOW,
  lastSeenAt: NOW,
  expiresAt: NOW + 60 * 1000,
  grantedBy: "client",
  eventId: "ev",
  displayKey: DISPLAY_KEY,
  ...extra
});

test("合言葉: オペレーターだけが読み書きできる。形の違う合言葉は書けない", async () => {
  await assertSucceeds(get(ref(asAdmin(), "displayKeys/ev")));
  await assertFails(get(ref(asGoogleUser(), "displayKeys/ev")));
  await assertFails(get(ref(asApprovedDisplay(), "displayKeys/ev")));
  await assertSucceeds(set(ref(asAdmin(), "displayKeys/ev3"), "abcdefghijklmnopqrstuvwxyz0123456789_-"));
  await assertFails(set(ref(asAdmin(), "displayKeys/ev3"), "short"));
  await assertFails(set(ref(asAdmin(), "displayKeys/ev3"), "has space in the key 0000000000000000"));
  await assertFails(set(ref(asGoogleUser(), "displayKeys/ev3"), "abcdefghijklmnopqrstuvwxyz0123456789_-"));
});

test("ディスプレイのセッション: 合言葉の合うセッションだけを作れる", async () => {
  const path = "render/events/ev/sessions/display2";
  await assertSucceeds(set(ref(asUnapprovedDisplay(), path), displaySession("display2")));
  // heartbeat（一部だけの update）も通る
  await assertSucceeds(update(ref(asUnapprovedDisplay(), path), { lastSeenAt: NOW, expiresAt: NOW + 60 * 1000, status: "active" }));
  await assertSucceeds(set(ref(asUnapprovedDisplay(), path), null));
  await assertFails(set(ref(asUnapprovedDisplay(), path), displaySession("display2", { displayKey: "wrong-key-000000000000000000000000" })));
  const { displayKey: _key, ...withoutKey } = displaySession("display2");
  await assertFails(set(ref(asUnapprovedDisplay(), path), withoutKey));
  // 合言葉の無いイベントには作れない
  await assertFails(set(ref(asUnapprovedDisplay(), "render/events/ev-nokey/sessions/display2"), displaySession("display2", { eventId: "ev-nokey" })));
  // 他人の uid の場所には作れない
  await assertFails(set(ref(asUnapprovedDisplay(), "render/events/ev/sessions/display3"), displaySession("display3")));
});

test("ディスプレイのセッション: 期限は今から1時間までしか書けない", async () => {
  const path = "render/events/ev/sessions/display2";
  await assertSucceeds(set(ref(asUnapprovedDisplay(), path), displaySession("display2", { expiresAt: NOW + 30 * 60 * 1000 })));
  await assertFails(set(ref(asUnapprovedDisplay(), path), displaySession("display2", { expiresAt: NOW + 2 * HOUR })));
});

test("表示状態: そのイベントで承認されたディスプレイだけが書ける（ほかのイベントの承認では書けない）", async () => {
  const state = { phase: "visible", updatedAt: NOW };
  await assertSucceeds(set(ref(asApprovedDisplay(), "render/events/ev/s1/state"), state));
  await assertFails(set(ref(asOtherEventDisplay(), "render/events/ev/s1/state"), state));
  await assertFails(set(ref(asUnapprovedDisplay(), "render/events/ev/s1/state"), state));
});

test("質問の読み取り: ディスプレイは、承認されたイベントの質問だけを読める", async () => {
  await assertSucceeds(get(ref(asApprovedDisplay(), "questions/normal/q0")));
  await assertFails(get(ref(asOtherEventDisplay(), "questions/normal/q0")));
  await assertFails(get(ref(asUnapprovedDisplay(), "questions/normal/q0")));
  // 無い質問（Pick Up Question の uid で通常の質問を見に行くとき）は、空として読める
  await assertSucceeds(get(ref(asUnapprovedDisplay(), "questions/normal/nothing")));
});

test("Pick Up Question の読み取り: ディスプレイの在席のイベントで承認されていれば読める", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await update(ref(context.database()), {
      "questions/pickup/p1": { uid: "p1", name: "Pick Up Question", question: "定番の質問", type: "pickup" },
      "render/displayPresence/display1": { sessionId: "sess", clientTimestamp: NOW, eventId: "ev" },
      "render/displayPresence/displayOther": { sessionId: "sess", clientTimestamp: NOW, eventId: "ev" }
    });
  });
  await assertSucceeds(get(ref(asApprovedDisplay(), "questions/pickup/p1")));
  // ev2 でしか承認されていないのに、在席で ev を名乗っても読めない
  await assertFails(get(ref(asOtherEventDisplay(), "questions/pickup/p1")));
  await assertFails(get(ref(asUnapprovedDisplay(), "questions/pickup/p1")));
  await assertSucceeds(get(ref(asUnapprovedDisplay(), "questions/pickup/nothing")));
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

// ---------------------------------------------------------------------------
// 表示用データ（render/events）の読み取り範囲
// ---------------------------------------------------------------------------

async function seedRenderData() {
  await env.withSecurityRulesDisabled(async (context) => {
    await update(ref(context.database()), {
      "render/events/ev/s1/state": { phase: "visible", updatedAt: NOW },
      "render/events/ev/s1/nowShowing": { uid: "q0" },
      "render/events/ev/activeSchedule": { eventId: "ev", scheduleId: "s1", lockedByUid: "admin1", lockedByEmail: "admin@example.com" },
      "render/events/ev/sessions/display1": { uid: "display1", sessionId: "x", status: "active" }
    });
  });
}

test("表示用データ: 日程ごとの表示データは誰でも読める（ディスプレイ用）", async () => {
  await seedRenderData();
  await assertSucceeds(get(ref(asGuest(), "render/events/ev/s1/state")));
  await assertSucceeds(get(ref(asGuest(), "render/events/ev/s1/nowShowing")));
  await assertSucceeds(get(ref(asApprovedDisplay(), "render/events/ev/s1/state")));
});

test("表示用データ: 割り当て・セッションとイベント全体は、オペレーターだけが読める", async () => {
  await seedRenderData();
  for (const path of ["render/events/ev", "render/events/ev/activeSchedule", "render/events/ev/sessions"]) {
    await assertFails(get(ref(asGuest(), path)));
    await assertFails(get(ref(asGoogleUser(), path)));
    await assertFails(get(ref(asUnapprovedDisplay(), path)));
    await assertSucceeds(get(ref(asAdmin(), path)));
  }
});

test("表示用データ: ディスプレイは自分のセッションだけを読み書きできる", async () => {
  await seedRenderData();
  await assertSucceeds(get(ref(asApprovedDisplay(), "render/events/ev/sessions/display1")));
  await assertFails(get(ref(asUnapprovedDisplay(), "render/events/ev/sessions/display1")));
});

test("割り当て: 書くのは GAS だけ。オペレーターは削除だけできる（日程・イベントの削除のため）", async () => {
  await seedRenderData();
  for (const path of ["render/events/ev/activeSchedule"]) {
    const value = { eventId: "ev", scheduleId: "s2" };
    await assertFails(set(ref(asAdmin(), path), value));
    await assertFails(update(ref(asAdmin(), path), { scheduleId: "s2" }));
    await assertFails(set(ref(asGoogleUser(), path), value));
    await assertFails(set(ref(asApprovedDisplay(), path), value));
    await assertFails(set(ref(asGoogleUser(), path), null));
    await assertFails(set(ref(asApprovedDisplay(), path), null));
    await assertSucceeds(set(ref(asAdmin(), path), null));
  }
});

// ---------------------------------------------------------------------------
// そのほかの書き込み範囲
// ---------------------------------------------------------------------------

test("signals: クライアントからは書き込めない（GAS だけが書く）", async () => {
  await assertFails(set(ref(asGuest(), "signals/logs"), { triggeredAt: NOW }));
  await assertFails(set(ref(asUnapprovedDisplay(), "signals/logs"), { triggeredAt: NOW }));
  await assertFails(set(ref(asAdmin(), "signals/logs"), { triggeredAt: NOW }));
});

test("質問フォーム: ラジオネームと質問が長すぎると、受付記録も質問も書き込めない", async () => {
  await assertSubmissionDenied(submitAsGuest("tok-valid", { radioName: "あ".repeat(51) }));
  await assertSubmissionDenied(submitAsGuest("tok-valid", { question: "あ".repeat(201) }));
  await assertSucceeds(submitAsGuest("tok-valid", { radioName: "あ".repeat(20), question: "あ".repeat(60) }));
});

test("質問の状態: 日程を挟まない場所には、ログインしていない人は書けない", async () => {
  await assertFails(
    set(ref(asGuest(), "questionStatus/ev/q0"), { answered: false, selecting: false, updatedAt: NOW })
  );
});

test("GL 応募: フォームの項目（同意を含む）は書けて、知らない項目は書けない", async () => {
  const path = "glIntake/applications/ev-open";
  const full = glApplication("ev-open", {
    phonetic: "おうぼ たろう",
    grade: "学部1年",
    gender: "回答しない",
    club: "",
    note: "よろしくお願いします",
    academicPath: [{ label: "学部", value: "人文社会科学部" }],
    privacyConsent: true
  });
  await assertSucceeds(set(ref(asGuest(), `${path}/a1`), full));
  await assertFails(set(ref(asGuest(), `${path}/a2`), { ...full, unknownField: "x" }));
  // 学籍番号は集めない（2026-12-18 に項目から外した）
  await assertFails(set(ref(asGuest(), `${path}/a4`), { ...full, studentId: "12345" }));
  await assertFails(set(ref(asGuest(), `${path}/a3`), { ...full, sourceType: "internal" }));
});

test("GL 応募: オペレーターは内部スタッフを登録できる", async () => {
  await assertSucceeds(
    set(ref(asAdmin(), "glIntake/applications/ev-after/i1"), glApplication("ev-after", { sourceType: "internal", shifts: { __default__: true } }))
  );
});

test("内部スタッフの削除: 応募と日程ごとの割り当てをまとめて削除できる", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await update(ref(context.database()), {
      "glIntake/applications/ev/i1": glApplication("ev", { sourceType: "internal" }),
      "glAssignments/ev/s1/i1": { status: "assigned", teamId: "1", updatedAt: NOW },
      "glAssignments/ev/s2/i1": { status: "assigned", teamId: "3", updatedAt: NOW }
    });
  });
  const assignments = normalizeAssignmentSnapshot({ s1: { i1: { status: "assigned", teamId: "1" } }, s2: { i1: { status: "assigned", teamId: "3" } } });
  const updates = buildGlApplicationCleanupUpdates({ eventId: "ev", applicationId: "i1", assignmentEntry: assignments.get("i1") });
  await assertSucceeds(update(ref(asAdmin()), updates));
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.database();
    assert.equal((await get(ref(db, "glIntake/applications/ev/i1"))).exists(), false);
    assert.equal((await get(ref(db, "glAssignments/ev/s1/i1"))).exists(), false);
    assert.equal((await get(ref(db, "glAssignments/ev/s2/i1"))).exists(), false);
  });
});

test("質問の読み方: オペレーターは、イベントの token を eventId で、質問を token で絞って読める。それ以外は読めない", async () => {
  const tokensOfEvent = (db) => get(query(ref(db, "questionIntake/tokens"), orderByChild("eventId"), equalTo("ev")));
  const questionsOfToken = (db) => get(query(ref(db, "questions/normal"), orderByChild("token"), equalTo("tok-valid")));
  const tokens = await assertSucceeds(tokensOfEvent(asAdmin()));
  assert.deepEqual(Object.keys(tokens.val()).sort(), ["tok-expired", "tok-revoked", "tok-valid"]);
  const questions = await assertSucceeds(questionsOfToken(asAdmin()));
  assert.deepEqual(Object.keys(questions.val()), ["q0"]);
  await assertFails(tokensOfEvent(asGoogleUser()));
  await assertFails(questionsOfToken(asGoogleUser()));
  await assertFails(questionsOfToken(asGuest()));
});

// ---------------------------------------------------------------------------
// ルビ辞書・質問の状態・受付のエラー記録の形
// ---------------------------------------------------------------------------

const dictionaryEntry = (uid, extra = {}) => ({ uid, term: "弘大", ruby: "ひろだい", enabled: true, updatedAt: NOW, ...extra });

test("ルビ辞書: オペレーターは決まった形の語を書ける。オペレーター以外は書けない", async () => {
  await assertSucceeds(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("d1")));
  // 画面が辞書を丸ごと戻すときの書き方
  await assertSucceeds(set(ref(asAdmin(), "dictionary"), { d1: dictionaryEntry("d1"), d2: dictionaryEntry("d2", { enabled: false }) }));
  // GAS が書く形（termKey・createdAt つき）
  await assertSucceeds(set(ref(asAdmin(), "dictionary/d3"), dictionaryEntry("d3", { termKey: "弘大", createdAt: NOW })));
  await assertSucceeds(set(ref(asAdmin(), "dictionary/d1"), null));
  await assertFails(set(ref(asGoogleUser(), "dictionary/d4"), dictionaryEntry("d4")));
  await assertFails(set(ref(asApprovedDisplay(), "dictionary/d4"), dictionaryEntry("d4")));
});

test("ルビ辞書: 長すぎる語・空の語・形の違う値・知らない項目は書けない", async () => {
  await assertFails(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("d1", { term: "あ".repeat(51) })));
  await assertFails(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("d1", { ruby: "あ".repeat(101) })));
  await assertFails(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("d1", { term: "" })));
  await assertFails(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("d1", { enabled: "yes" })));
  await assertFails(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("other")));
  await assertFails(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("d1", { note: "x" })));
  const { ruby: _ruby, ...withoutRuby } = dictionaryEntry("d1");
  await assertFails(set(ref(asAdmin(), "dictionary/d1"), withoutRuby));
  await assertSucceeds(set(ref(asAdmin(), "dictionary/d1"), dictionaryEntry("d1", { term: "あ".repeat(50), ruby: "あ".repeat(100) })));
});

test("質問の状態: answered・selecting・updatedAt だけを書ける", async () => {
  const base = "questionStatus/ev/s1/q0";
  await assertSucceeds(update(ref(asAdmin()), { [`${base}/answered`]: true, [`${base}/selecting`]: false, [`${base}/updatedAt`]: NOW }));
  await assertFails(update(ref(asAdmin()), { [`${base}/note`]: "x" }));
  await assertFails(set(ref(asAdmin(), base), { answered: true, selecting: false, updatedAt: NOW, extra: 1 }));
});

test("表示中の質問（nowShowing）と表示の報告には、質問の uid だけを書ける", async () => {
  await assertSucceeds(set(ref(asAdmin(), nowShowingPath), { uid: "q0" }));
  await assertFails(set(ref(asAdmin(), nowShowingPath), { uid: "q0", name: "古い形", question: "q" }));
  await assertFails(update(ref(asAdmin(), nowShowingPath), { sideTelopRight: "右" }));
  await assertFails(set(ref(asApprovedDisplay(), "render/events/ev/s1/state"), { phase: "visible", nowShowing: { uid: "q0", name: "x" } }));
});

test("古い形の場所・項目（ローテーション・送信エラーの記録・日程の参加者数・GL の teams）は書けない", async () => {
  await assertFails(set(ref(asAdmin(), "render/events/ev/rotationAssignments/activeSchedule"), { eventId: "ev" }));
  await assertFails(set(ref(asAdmin(), "questionIntake/submissionErrors/e1"), { message: "x" }));
  await assertFails(set(ref(asAdmin(), "questionIntake/schedules/ev/s1"), { label: "1日目", participantCount: 3 }));
  await assertFails(update(ref(asAdmin(), "glIntake/events/ev"), { teams: ["1班"] }));
  await assertFails(update(ref(asAdmin(), "questionIntake/tokens/tok-valid"), { participantId: "p1" }));
});

// 学部・学科の一覧（全体で共通・イベントごと）の種別
test("学部・学科: 種別は学部・大学院（修士）・大学院（博士）だけ書ける", async () => {
  const db = asAdmin();
  const entry = (kind) => ({ faculty: "理工学研究科", kind, fallbackLabel: "専攻", departmentLabel: "専攻" });
  await assertSucceeds(set(ref(db, "glIntake/facultyCatalog"), { faculties: [entry("undergraduate"), entry("master"), entry("doctoral")] }));
  await assertFails(set(ref(db, "glIntake/facultyCatalog"), { faculties: [entry("graduate")] }));
  await assertSucceeds(set(ref(db, "glIntake/events/ev-open/faculties"), [entry("master")]));
  await assertFails(set(ref(db, "glIntake/events/ev-open/faculties"), [entry("phd")]));
  // 種別の無いもの（前に保存した形）も書ける
  await assertSucceeds(set(ref(db, "glIntake/facultyCatalog"), { faculties: [{ faculty: "教育学部" }] }));
});
