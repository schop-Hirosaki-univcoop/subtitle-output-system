// event-cleanup.js: イベントを削除するときに、ほかの場所に残るデータの削除パスを組み立てます。
// ルールでは親の場所をまとめて削除できないもの（書き込み権限が子の場所にしかないもの）があるため、
// 読み取った子の場所を1つずつ null にするパスを作ります。

const ensureKey = (value) => String(value ?? "").trim();
const childKeys = (branch) =>
  branch && typeof branch === "object" ? Object.keys(branch).map(ensureKey).filter(Boolean) : [];

/**
 * イベントに紐づくデータ（GL・GL の割り当て・質問の状態・表示用データ）の削除パスを返します。
 * operatorPresence は、ルール上ほかのオペレーターの分を削除できないため対象にしません（切断時に消えます）。
 * @param {{
 *   eventId: string,
 *   glConfig?: { slug?: string } | null,
 *   glApplications?: Record<string, unknown> | null,
 *   glAssignments?: Record<string, Record<string, unknown>> | null,
 *   renderBranch?: Record<string, unknown> | null
 * }} input
 * @returns {Record<string, null>}
 */
export function buildEventCleanupUpdates({
  eventId,
  glConfig = null,
  glApplications = null,
  glAssignments = null,
  renderBranch = null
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

  return updates;
}
