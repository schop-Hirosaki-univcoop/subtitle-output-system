// event-cleanup.js: イベントを削除するときに、ほかの場所に残るデータの削除パスを組み立てます。
// ルールでは親の場所をまとめて削除できないもの（書き込み権限が子の場所にしかないもの）があるため、
// 読み取った子の場所を1つずつ null にするパスを作ります。

const ensureKey = (value) => String(value ?? "").trim();
const childKeys = (branch) =>
  branch && typeof branch === "object" ? Object.keys(branch).map(ensureKey).filter(Boolean) : [];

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
  const eventKey = ensureKey(eventId);
  if (!eventKey) {
    throw new Error("イベントIDが不明です。");
  }
  const updates = {
    [`glIntake/events/${eventKey}`]: null,
    [`questionStatus/${eventKey}`]: null
  };

  const slug = ensureKey(glConfig && typeof glConfig === "object" ? glConfig.slug : "");
  if (slug) {
    updates[`glIntake/slugIndex/${slug}`] = null;
  }

  childKeys(glApplications).forEach((applicationId) => {
    updates[`glIntake/applications/${eventKey}/${applicationId}`] = null;
  });

  if (glAssignments && typeof glAssignments === "object") {
    childKeys(glAssignments).forEach((scheduleId) => {
      childKeys(glAssignments[scheduleId]).forEach((glId) => {
        updates[`glAssignments/${eventKey}/${scheduleId}/${glId}`] = null;
      });
    });
  }

  // render/events/{eventId} は日程ごとのデータ・activeSchedule などを個別に、sessions は uid ごとに削除する
  if (renderBranch && typeof renderBranch === "object") {
    childKeys(renderBranch).forEach((key) => {
      if (key === "sessions") {
        childKeys(renderBranch.sessions).forEach((uid) => {
          updates[`render/events/${eventKey}/sessions/${uid}`] = null;
        });
      } else {
        updates[`render/events/${eventKey}/${key}`] = null;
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
  const tokens = new Set(Array.from(questionTokens || [], ensureKey).filter(Boolean));
  tokens.forEach((token) => {
    updates[`questionIntake/submissions/${token}`] = null;
  });
  if (tokens.size && normalQuestions && typeof normalQuestions === "object") {
    Object.entries(normalQuestions).forEach(([uid, question]) => {
      const questionToken = ensureKey(question && typeof question === "object" ? question.token : "");
      const uidKey = ensureKey(uid);
      if (uidKey && tokens.has(questionToken)) {
        updates[`questions/normal/${uidKey}`] = null;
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
  const eventKey = ensureKey(eventId);
  const scheduleKey = ensureKey(scheduleId);
  if (!eventKey || !scheduleKey) {
    throw new Error("イベントIDまたは日程IDが不明です。");
  }
  const updates = {
    [`render/events/${eventKey}/${scheduleKey}`]: null,
    [`questionStatus/${eventKey}/${scheduleKey}`]: null,
    [`glIntake/events/${eventKey}/schedules/${scheduleKey}`]: null,
    [`glIntake/events/${eventKey}/scheduleTeams/${scheduleKey}`]: null
  };

  const activeScheduleId = ensureKey(activeSchedule && typeof activeSchedule === "object" ? activeSchedule.scheduleId : "");
  if (activeScheduleId && activeScheduleId === scheduleKey) {
    updates[`render/events/${eventKey}/activeSchedule`] = null;
  }

  childKeys(glAssignments).forEach((glId) => {
    updates[`glAssignments/${eventKey}/${scheduleKey}/${glId}`] = null;
  });

  addQuestionCleanupUpdates(updates, questionTokens, normalQuestions);

  return updates;
}
