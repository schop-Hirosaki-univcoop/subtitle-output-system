// firebase.js: オペレーター向けのFirebase初期化と参照ユーティリティをまとめています。
import { getApps } from "../shared/firebase/sdk-app.js";
import { getFirebaseApp, getFirebaseDatabase, prepareAuth } from "../shared/firebase/app.js";
import {
  ref,
  update,
  remove,
  set,
  get,
  onValue,
  serverTimestamp,
  push,
  query,
  limitToLast,
  orderByChild,
  equalTo,
  child,
  onDisconnect,
  runTransaction,
  enableLogging
} from "../shared/firebase/sdk-database.js";
import {
  initializeAuth,
  getAuth,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut,
  onAuthStateChanged,
  getIdToken
} from "../shared/firebase/sdk-auth.js";

import { createOperatorPresenceStore } from "./operator-presence-store.js";
import { getRenderStatePath, getNowShowingPath, getSideTelopPath, getQuestionStatusPath } from "../shared/channel-paths.js";
import {
  DISPLAY_PRESENCE_PATH,
  NORMAL_QUESTIONS_PATH,
  PICKUP_QUESTIONS_PATH,
  QUESTION_INTAKE_EVENTS_PATH,
  QUESTION_INTAKE_SCHEDULES_PATH,
  QUESTION_INTAKE_TOKENS_PATH,
  LOGS_UPDATE_SIGNAL_PATH,
  DICTIONARY_PATH,
  OPERATOR_CHAT_MESSAGES_PATH,
  OPERATOR_CHAT_READS_PATH,
  GL_EVENTS_PATH,
  GL_SLUG_INDEX_PATH,
  GL_FACULTY_CATALOG_PATH,
  OPERATOR_PRESENCE_PATH,
  operatorPresenceEventPath,
  operatorPresenceEntryPath,
  displayPresencePath,
  questionIntakeScheduleTokenPath,
  activeSchedulePath,
  glEventConfigPath,
  glApplicationsPath,
  glAssignmentsPath
} from "../shared/rtdb-paths.js";

// 認証の初期化（initializeAuth）は最初の1回だけ行うため、アプリを作る前に既存のアプリがあるかを見ておく
const apps = getApps();
export const app = getFirebaseApp();
export const database = getFirebaseDatabase();

export const auth = prepareAuth(
  apps.length
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: inMemoryPersistence,
        popupRedirectResolver: browserPopupRedirectResolver
      })
);
export const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

export const displayPresenceRootRef = ref(database, DISPLAY_PRESENCE_PATH);
export const pickupQuestionsRef = ref(database, PICKUP_QUESTIONS_PATH);
export const questionIntakeEventsRef = ref(database, QUESTION_INTAKE_EVENTS_PATH);
export const questionIntakeSchedulesRef = ref(database, QUESTION_INTAKE_SCHEDULES_PATH);
export const questionIntakeTokensRef = ref(database, QUESTION_INTAKE_TOKENS_PATH);
export const updateTriggerRef = ref(database, LOGS_UPDATE_SIGNAL_PATH);
export const dictionaryRef = ref(database, DICTIONARY_PATH);
export const operatorChatMessagesRef = ref(database, OPERATOR_CHAT_MESSAGES_PATH);
export const operatorChatReadsRef = ref(database, OPERATOR_CHAT_READS_PATH);
export const glIntakeEventsRef = ref(database, GL_EVENTS_PATH);
export const glIntakeSlugIndexRef = ref(database, GL_SLUG_INDEX_PATH);
export const glIntakeFacultyCatalogRef = ref(database, GL_FACULTY_CATALOG_PATH);
/** すべてのイベントの在席（自分の古い在席をまとめて消すときに読む） */
export const operatorPresenceRootRef = ref(database, OPERATOR_PRESENCE_PATH);

/**
 * レンダリング状態の参照を返します。
 * eventIdとscheduleIdが必須です。
 * @param {string} eventId イベントID（必須）
 * @param {string} scheduleId スケジュールID
 * @returns {import("firebase/database").DatabaseReference}
 * @throws {Error} eventIdが空の場合
 */
export function getRenderRef(eventId = "", scheduleId = "") {
  const path = getRenderStatePath(eventId, scheduleId);
  return ref(database, path);
}

/**
 * 現在表示中の字幕データの参照を返します。
 * eventIdとscheduleIdが必須です。
 * @param {string} eventId イベントID（必須）
 * @param {string} scheduleId スケジュールID
 * @returns {import("firebase/database").DatabaseReference}
 * @throws {Error} eventIdが空の場合
 */
export function getNowShowingRef(eventId = "", scheduleId = "") {
  const path = getNowShowingPath(eventId, scheduleId);
  return ref(database, path);
}

/**
 * サイドテロップのプリセットの参照を返します。
 * eventIdとscheduleIdが必須です。
 * @param {string} eventId イベントID（必須）
 * @param {string} scheduleId スケジュールID
 * @returns {import("firebase/database").DatabaseReference}
 * @throws {Error} eventIdが空の場合
 */
export function getSideTelopsRef(eventId = "", scheduleId = "") {
  const path = getSideTelopPath(eventId, scheduleId);
  return ref(database, path);
}

/**
 * 質問ステータスの参照を返します。
 * 通常質問: questionStatus/${eventId}/${scheduleId}
 * Pick Up Question: questionStatus/${eventId}/${scheduleId}
 * @param {string} eventId イベントID
 * @param {boolean} isPickup Pick Up Questionかどうか
 * @param {string} scheduleId スケジュールID（Pick Up Questionの場合に使用）
 * @returns {import("firebase/database").DatabaseReference}
 */
export function getQuestionStatusRef(eventId = "", isPickup = false, scheduleId = "") {
  const path = getQuestionStatusPath(eventId, isPickup, scheduleId);
  return ref(database, path);
}

// 以下の参照は、キーが空のときにエラーを投げます（scripts/shared/rtdb-paths.js を参照）。
// 以前は親やルートの参照を返していたため、呼ぶ側の確認が漏れると親ごと消す・ルートに書く危険がありました。

export function getOperatorPresenceEventRef(eventId) {
  return ref(database, operatorPresenceEventPath(eventId));
}

export function getDisplayPresenceEntryRef(uid) {
  return ref(database, displayPresencePath(uid));
}

export function getOperatorPresenceEntryRef(eventId, sessionId) {
  return ref(database, operatorPresenceEntryPath(eventId, sessionId));
}

/**
 * 日程ごとの質問フォーム共通リンクの token への参照（管理者だけが読み書きできる）。
 * scripts/shared/question-links.js を参照。
 */
export function getScheduleTokenRef(eventId, scheduleId) {
  return ref(database, questionIntakeScheduleTokenPath(eventId, scheduleId));
}

/**
 * ディスプレイの割り当て（どの日程を表示するか）への参照。GAS の lockDisplaySchedule_ だけが書く。
 * 日程の競合判定の唯一の正解（scripts/shared/schedule-conflict.js を参照）。
 */
export function getActiveScheduleRef(eventId) {
  return ref(database, activeSchedulePath(eventId));
}

export function getGlEventConfigRef(eventId) {
  return ref(database, glEventConfigPath(eventId));
}

export function getGlApplicationsRef(eventId) {
  return ref(database, glApplicationsPath(eventId));
}

export function getGlAssignmentsRef(eventId) {
  return ref(database, glAssignmentsPath(eventId));
}

/**
 * オペレーターの在席（operatorPresence/{eventId}）の購読を、イベント管理画面とテロップ操作画面で共有する。
 * 使い方は operator-presence-store.js。
 */
export const operatorPresenceStore = createOperatorPresenceStore({
  subscribe: (eventId, next, fail) =>
    onValue(getOperatorPresenceEventRef(eventId), (snapshot) => next(snapshot.val() || {}), fail)
});

/**
 * 質問フォームのリンク（token）から投稿された質問だけを読みます（questions/normal を token で絞る。全件は読まない）。
 * @param {Iterable<string>} tokens
 * @returns {Promise<Record<string, object>>} uid ごとの質問
 */
export async function getNormalQuestionsByTokens(tokens) {
  const unique = Array.from(new Set(Array.from(tokens || [], (token) => String(token || "").trim()).filter(Boolean)));
  const snapshots = await Promise.all(
    unique.map((token) => get(query(ref(database, NORMAL_QUESTIONS_PATH), orderByChild("token"), equalTo(token))))
  );
  return snapshots.reduce((all, snapshot) => Object.assign(all, snapshot.exists() ? snapshot.val() || {} : {}), {});
}

export {
  ref,
  update,
  remove,
  set,
  get,
  onValue,
  serverTimestamp,
  push,
  query,
  limitToLast,
  orderByChild,
  equalTo,
  child,
  onDisconnect,
  runTransaction,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut,
  onAuthStateChanged,
  getIdToken,
  enableLogging
};

// Console helper for operators: expose auth/database handles so `firebase.auth()` style
// snippets from the docs keep working in DevTools.
if (typeof window !== "undefined") {
  const compatFirebase = (window.firebase ||= {});
  compatFirebase.auth = () => auth;
  compatFirebase.database ||= {};
  compatFirebase.database.enableLogging = enableLogging;

  // Direct handles for debugging (e.g. window.__opFirebase.auth.currentUser)
  window.__opFirebase = {
    app,
    auth,
    database,
    getIdToken,
    enableLogging
  };
}