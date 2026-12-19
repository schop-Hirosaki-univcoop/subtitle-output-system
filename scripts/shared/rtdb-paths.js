// rtdb-paths.js: Realtime Database のパスを組み立てる関数をまとめています。
// パスは必ずこのファイル（と channel-paths.js）の関数で作ってください。
//
// どの関数も、キーが空のとき・Firebase のキーに使えない文字（. # $ [ ] /）を含むときはエラーを投げます。
// 空のキーで組み立てると親の場所を指してしまい、`update` で null を書くと親ごと消える・`push` でルートに書く、
// といった事故になるためです。
import { normalizeScheduleId } from "./channel-paths.js";

const INVALID_KEY_PATTERN = /[.#$[\]/]/;

/**
 * パスの1区切りに使えるキーかどうか（空でなく、Firebase のキーに使えない文字を含まない）。
 * URL から受け取った値など、利用者が変えられる値を確かめるときに使います。
 * @param {unknown} value
 * @returns {boolean}
 */
export function isUsableKey(value) {
  const key = String(value ?? "").trim();
  return key !== "" && !INVALID_KEY_PATTERN.test(key);
}

/**
 * パスの1区切りに使うキーを検査して返します。
 * @param {unknown} value
 * @param {string} name エラーメッセージに出す名前
 * @returns {string}
 */
export function requireKey(value, name = "key") {
  const key = String(value ?? "").trim();
  if (!key) {
    throw new Error(`${name} is required for the database path`);
  }
  if (!isUsableKey(key)) {
    throw new Error(`${name} contains a character that cannot be used in a database key`);
  }
  return key;
}

// --- 質問フォーム（questionIntake） ---

export const QUESTION_INTAKE_EVENTS_PATH = "questionIntake/events";
export const QUESTION_INTAKE_SCHEDULES_PATH = "questionIntake/schedules";
export const QUESTION_INTAKE_TOKENS_PATH = "questionIntake/tokens";

export const questionIntakeEventPath = (eventId) => `${QUESTION_INTAKE_EVENTS_PATH}/${requireKey(eventId, "eventId")}`;

export const questionIntakeSchedulesPath = (eventId) =>
  `${QUESTION_INTAKE_SCHEDULES_PATH}/${requireKey(eventId, "eventId")}`;

export const questionIntakeSchedulePath = (eventId, scheduleId) =>
  `${questionIntakeSchedulesPath(eventId)}/${requireKey(scheduleId, "scheduleId")}`;

export const questionIntakeTokenPath = (token) => `${QUESTION_INTAKE_TOKENS_PATH}/${requireKey(token, "token")}`;

/** 日程ごとの共通リンクの token（scripts/shared/question-links.js を参照） */
export const questionIntakeScheduleTokensPath = (eventId) =>
  `questionIntake/scheduleTokens/${requireKey(eventId, "eventId")}`;

export const questionIntakeScheduleTokenPath = (eventId, scheduleId) =>
  `${questionIntakeScheduleTokensPath(eventId)}/${requireKey(scheduleId, "scheduleId")}`;

export const questionIntakeSubmissionsPath = (token) => `questionIntake/submissions/${requireKey(token, "token")}`;

export const questionIntakeSubmissionPath = (token, questionUid) =>
  `${questionIntakeSubmissionsPath(token)}/${requireKey(questionUid, "questionUid")}`;

// --- 質問（questions）と質問の状態（questionStatus） ---

export const QUESTIONS_PATH = "questions";
export const NORMAL_QUESTIONS_PATH = "questions/normal";
export const PICKUP_QUESTIONS_PATH = "questions/pickup";

export const normalQuestionPath = (uid) => `${NORMAL_QUESTIONS_PATH}/${requireKey(uid, "uid")}`;

export const pickupQuestionPath = (uid) => `${PICKUP_QUESTIONS_PATH}/${requireKey(uid, "uid")}`;

export const questionStatusEventPath = (eventId) => `questionStatus/${requireKey(eventId, "eventId")}`;

/**
 * 日程ごとの質問の状態（questionStatus/{eventId}/{scheduleId}）。
 * 日程IDは channel-paths.js の getQuestionStatusPath と同じく normalizeScheduleId で正規化します。
 */
export const questionStatusSchedulePath = (eventId, scheduleId) =>
  `${questionStatusEventPath(eventId)}/${requireKey(normalizeScheduleId(scheduleId), "scheduleId")}`;

/** 1件の質問の状態（questionStatus/{eventId}/{scheduleId}/{uid}） */
export const questionStatusEntryPath = (eventId, scheduleId, uid) =>
  `${questionStatusSchedulePath(eventId, scheduleId)}/${requireKey(uid, "uid")}`;

// --- GL（glIntake・glAssignments） ---

export const GL_EVENTS_PATH = "glIntake/events";
export const GL_SLUG_INDEX_PATH = "glIntake/slugIndex";
export const GL_APPLICATIONS_PATH = "glIntake/applications";
export const GL_FACULTY_CATALOG_PATH = "glIntake/facultyCatalog";
export const GL_ASSIGNMENTS_PATH = "glAssignments";

export const glEventConfigPath = (eventId) => `${GL_EVENTS_PATH}/${requireKey(eventId, "eventId")}`;

export const glEventSchedulePath = (eventId, scheduleId) =>
  `${glEventConfigPath(eventId)}/schedules/${requireKey(scheduleId, "scheduleId")}`;

export const glEventScheduleTeamsPath = (eventId, scheduleId) =>
  `${glEventConfigPath(eventId)}/scheduleTeams/${requireKey(scheduleId, "scheduleId")}`;

export const glSlugIndexPath = (slug) => `${GL_SLUG_INDEX_PATH}/${requireKey(slug, "slug")}`;

export const glApplicationsPath = (eventId) => `${GL_APPLICATIONS_PATH}/${requireKey(eventId, "eventId")}`;

export const glApplicationPath = (eventId, applicationId) =>
  `${glApplicationsPath(eventId)}/${requireKey(applicationId, "applicationId")}`;

export const glAssignmentsPath = (eventId) => `${GL_ASSIGNMENTS_PATH}/${requireKey(eventId, "eventId")}`;

export const glScheduleAssignmentsPath = (eventId, scheduleId) =>
  `${glAssignmentsPath(eventId)}/${requireKey(scheduleId, "scheduleId")}`;

export const glAssignmentPath = (eventId, scheduleId, glId) =>
  `${glScheduleAssignmentsPath(eventId, scheduleId)}/${requireKey(glId, "glId")}`;

/**
 * 旧形式の割り当て（glAssignments/{eventId}/{glId} に直接 status などを置いた形）の1項目。
 * ルールでは glAssignments/{eventId}/{x} を丸ごと書けない（書き込み権限は1つ下の場所にある）ため、項目ごとに消します。
 */
export const glLegacyAssignmentFieldPath = (eventId, glId, field) =>
  `${glAssignmentsPath(eventId)}/${requireKey(glId, "glId")}/${requireKey(field, "field")}`;

// --- 表示（render）と在席（presence） ---

export const DISPLAY_PRESENCE_PATH = "render/displayPresence";
export const OPERATOR_PRESENCE_PATH = "operatorPresence";

export const renderEventPath = (eventId) => `render/events/${requireKey(eventId, "eventId")}`;

/**
 * render/events/{eventId} の直下の1つの子（日程ごとのデータ・activeSchedule・sessions）。
 * 読み取った子のキーをそのまま消すときに使います。日程のデータは renderSchedulePath を使ってください。
 */
export const renderEventChildPath = (eventId, key) => `${renderEventPath(eventId)}/${requireKey(key, "key")}`;

/** 日程ごとの表示データ（channel-paths.js の getRenderStatePath などの親。日程IDは normalizeScheduleId で正規化） */
export const renderSchedulePath = (eventId, scheduleId) =>
  renderEventChildPath(eventId, normalizeScheduleId(scheduleId));

/** ディスプレイの割り当て（どの日程を表示するか）。GAS の lockDisplaySchedule_ だけが書きます */
export const activeSchedulePath = (eventId) => `${renderEventPath(eventId)}/activeSchedule`;

export const displaySessionsPath = (eventId) => `${renderEventPath(eventId)}/sessions`;

export const displaySessionPath = (eventId, uid) => `${displaySessionsPath(eventId)}/${requireKey(uid, "uid")}`;

export const displayPresencePath = (uid) => `${DISPLAY_PRESENCE_PATH}/${requireKey(uid, "uid")}`;

/**
 * イベントごとのディスプレイの合言葉（表示URLの key）。オペレーターだけが読み書きできます。
 * ディスプレイはセッションに合言葉を入れ、ルールは合言葉の合うセッションだけを受け付けます。
 */
export const displayKeyPath = (eventId) => `displayKeys/${requireKey(eventId, "eventId")}`;

/** イベントごとの、承認されたディスプレイ（{uid: true}）。GAS の lockDisplaySchedule_ が書き、毎回入れ替えます */
export const displayApprovalsPath = (eventId) => `screens/approved/${requireKey(eventId, "eventId")}`;

export const operatorPresenceEventPath = (eventId) => `${OPERATOR_PRESENCE_PATH}/${requireKey(eventId, "eventId")}`;

export const operatorPresenceEntryPath = (eventId, sessionId) =>
  `${operatorPresenceEventPath(eventId)}/${requireKey(sessionId, "sessionId")}`;

// --- その他 ---

export const DICTIONARY_PATH = "dictionary";
export const LOGS_HISTORY_PATH = "logs/history";
export const LOGS_UPDATE_SIGNAL_PATH = "signals/logs";
export const OPERATOR_CHAT_MESSAGES_PATH = "operatorChat/messages";
export const OPERATOR_CHAT_READS_PATH = "operatorChat/reads";

export const dictionaryEntryPath = (uid) => `${DICTIONARY_PATH}/${requireKey(uid, "uid")}`;

export const operatorChatReadPath = (uid) => `${OPERATOR_CHAT_READS_PATH}/${requireKey(uid, "uid")}`;
