// event-cleanup.js: イベントを削除するときに、ほかの場所に残るデータの削除パスを組み立てます。
// ルールでは親の場所をまとめて削除できないもの（書き込み権限が子の場所にしかないもの）があるため、
// 読み取った子の場所を1つずつ null にするパスを作ります。
import {
  glEventConfigPath,
  glEventSchedulePath,
  glEventScheduleTeamsPath,
  glSlugIndexPath,
  glApplicationPath,
  glAssignmentPath,
  glLegacyAssignmentFieldPath,
  questionStatusEventPath,
  questionStatusSchedulePath,
  renderEventChildPath,
  renderSchedulePath,
  displaySessionPath,
  activeSchedulePath,
  displayKeyPath,
  displayApprovalsPath,
  questionIntakeSubmissionsPath,
  normalQuestionPath
} from "../../scripts/shared/rtdb-paths.js";
import { ensureString } from "../../scripts/shared/text.js";

const childKeys = (branch) =>
  branch && typeof branch === "object" ? Object.keys(branch).map(ensureString).filter(Boolean) : [];

/**
 * イベントに紐づくデータ（GL・GL の割り当て・質問・質問の状態・表示用データ）の削除パスを返します。
 * 質問（questions/normal）と受付記録（questionIntake/submissions）は、イベントの質問フォームのリンク（token）から
 * 投稿されたものを対象にします（質問はイベント単位で並んでいないため、token で見分けます）。
 * operatorPresence は、ルール上ほかのオペレーターの分を削除できないため対象にしません（切断時に消えます）。
 * @param {{
 *   eventId: string,
 *   glConfig?: { slug?: string } | null,
 *   glApplications?: Record<string, unknown> | null,
 *   glAssignments?: Record<string, Record<string, unknown>> | null,
 *   renderBranch?: Record<string, unknown> | null,
 *   questionTokens?: Iterable<string>,
 *   normalQuestions?: Record<string, { token?: string }> | null
 * }} input
 * @returns {Record<string, null>}
 */
export function buildEventCleanupUpdates({
  eventId,
  glConfig = null,
  glApplications = null,
  glAssignments = null,
  renderBranch = null,
  questionTokens = [],
  normalQuestions = null
}) {
  const eventKey = ensureString(eventId);
  if (!eventKey) {
    throw new Error("イベントIDが不明です。");
  }
  const updates = {
    [glEventConfigPath(eventKey)]: null,
    [questionStatusEventPath(eventKey)]: null,
    // ディスプレイの合言葉と承認も消す（同じ ID のイベントを作り直しても、前のディスプレイが使えないように）
    [displayKeyPath(eventKey)]: null,
    [displayApprovalsPath(eventKey)]: null
  };

  const slug = ensureString(glConfig && typeof glConfig === "object" ? glConfig.slug : "");
  if (slug) {
    updates[glSlugIndexPath(slug)] = null;
  }

  childKeys(glApplications).forEach((applicationId) => {
    updates[glApplicationPath(eventKey, applicationId)] = null;
  });

  if (glAssignments && typeof glAssignments === "object") {
    childKeys(glAssignments).forEach((scheduleId) => {
      childKeys(glAssignments[scheduleId]).forEach((glId) => {
        updates[glAssignmentPath(eventKey, scheduleId, glId)] = null;
      });
    });
  }

  // render/events/{eventId} は日程ごとのデータ・activeSchedule などを個別に、sessions は uid ごとに削除する
  if (renderBranch && typeof renderBranch === "object") {
    childKeys(renderBranch).forEach((key) => {
      if (key === "sessions") {
        childKeys(renderBranch.sessions).forEach((uid) => {
          updates[displaySessionPath(eventKey, uid)] = null;
        });
      } else {
        updates[renderEventChildPath(eventKey, key)] = null;
      }
    });
  }

  addQuestionCleanupUpdates(updates, questionTokens, normalQuestions);

  return updates;
}

/**
 * 質問フォームのリンク（token）から投稿された質問（questions/normal）と受付記録（questionIntake/submissions）の
 * 削除パスを updates に足します。
 * @param {Record<string, null>} updates
 * @param {Iterable<string>} questionTokens
 * @param {Record<string, { token?: string }> | null} normalQuestions
 */
function addQuestionCleanupUpdates(updates, questionTokens, normalQuestions) {
  const tokens = new Set(Array.from(questionTokens || [], ensureString).filter(Boolean));
  tokens.forEach((token) => {
    updates[questionIntakeSubmissionsPath(token)] = null;
  });
  if (tokens.size && normalQuestions && typeof normalQuestions === "object") {
    Object.entries(normalQuestions).forEach(([uid, question]) => {
      const questionToken = ensureString(question && typeof question === "object" ? question.token : "");
      const uidKey = ensureString(uid);
      if (uidKey && tokens.has(questionToken)) {
        updates[normalQuestionPath(uidKey)] = null;
      }
    });
  }
}

/**
 * 日程に紐づくデータ（表示用データ・GL の割り当てと設定・質問・質問の状態）の削除パスを返します。
 * ディスプレイがこの日程を表示中なら（activeSchedule の scheduleId が一致）、activeSchedule も消します
 * （消さないと、削除した日程に固定されたままになり、解決できない競合ダイアログが出るため）。
 * @param {{
 *   eventId: string,
 *   scheduleId: string,
 *   activeSchedule?: { scheduleId?: string } | null,
 *   glAssignments?: Record<string, unknown> | null,
 *   questionTokens?: Iterable<string>,
 *   normalQuestions?: Record<string, { token?: string }> | null
 * }} input glAssignments はこの日程の分（glAssignments/{eventId}/{scheduleId}）
 * @returns {Record<string, null>}
 */
export function buildScheduleCleanupUpdates({
  eventId,
  scheduleId,
  activeSchedule = null,
  glAssignments = null,
  questionTokens = [],
  normalQuestions = null
}) {
  const eventKey = ensureString(eventId);
  const scheduleKey = ensureString(scheduleId);
  if (!eventKey || !scheduleKey) {
    throw new Error("イベントIDまたは日程IDが不明です。");
  }
  const updates = {
    [renderSchedulePath(eventKey, scheduleKey)]: null,
    [questionStatusSchedulePath(eventKey, scheduleKey)]: null,
    [glEventSchedulePath(eventKey, scheduleKey)]: null,
    [glEventScheduleTeamsPath(eventKey, scheduleKey)]: null
  };

  const activeScheduleId = ensureString(activeSchedule && typeof activeSchedule === "object" ? activeSchedule.scheduleId : "");
  if (activeScheduleId && activeScheduleId === scheduleKey) {
    updates[activeSchedulePath(eventKey)] = null;
  }

  childKeys(glAssignments).forEach((glId) => {
    updates[glAssignmentPath(eventKey, scheduleKey, glId)] = null;
  });

  addQuestionCleanupUpdates(updates, questionTokens, normalQuestions);

  return updates;
}

// 旧形式の割り当て（glAssignments/{eventId}/{glId} の直下）に置かれていた項目
const LEGACY_ASSIGNMENT_FIELDS = ["status", "teamId", "updatedAt", "updatedByUid", "updatedByName", "schedules"];

/**
 * 内部スタッフ（GL の応募）1件と、その割り当ての削除パスを返します。
 * 割り当ては normalizeAssignmentSnapshot（gl-utils.js）の結果の1件で、
 * 日程ごとの割り当て（schedules）と旧形式の割り当て（fallback）を含みます。
 * 旧形式は glAssignments/{eventId}/{glId} を丸ごと消すとルールで拒まれ、まとめた書き込み全体が失敗するため、項目ごとに消します。
 * @param {{
 *   eventId: string,
 *   applicationId: string,
 *   assignmentEntry?: { fallback?: unknown, schedules?: Map<string, unknown> } | null
 * }} input
 * @returns {Record<string, null>}
 */
export function buildGlApplicationCleanupUpdates({ eventId, applicationId, assignmentEntry = null }) {
  const eventKey = ensureString(eventId);
  const applicationKey = ensureString(applicationId);
  if (!eventKey) {
    throw new Error("イベントIDが無効です。");
  }
  if (!applicationKey) {
    throw new Error("応募IDが無効です。");
  }
  const updates = {
    [glApplicationPath(eventKey, applicationKey)]: null
  };
  const scheduleKeys =
    assignmentEntry?.schedules instanceof Map ? Array.from(assignmentEntry.schedules.keys(), ensureString).filter(Boolean) : [];
  scheduleKeys.forEach((scheduleKey) => {
    updates[glAssignmentPath(eventKey, scheduleKey, applicationKey)] = null;
  });
  if (assignmentEntry?.fallback) {
    // 旧形式では、日程ごとの割り当ても glAssignments/{eventId}/{glId}/{scheduleId} に置かれていた
    new Set([...LEGACY_ASSIGNMENT_FIELDS, ...scheduleKeys]).forEach((field) => {
      updates[glLegacyAssignmentFieldPath(eventKey, applicationKey, field)] = null;
    });
  }
  return updates;
}
