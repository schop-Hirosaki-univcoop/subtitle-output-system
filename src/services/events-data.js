// events-data.js: イベントの読み込み・追加・名前の変更・削除（Realtime Database）です。
import { database, ref, get, set, update, getNormalQuestionsByTokens } from "../../scripts/shared/firebase/client.js";
import { generateShortId, normalizeKey } from "../../scripts/shared/admin-utils.js";
import {
  QUESTION_INTAKE_EVENTS_PATH,
  QUESTION_INTAKE_SCHEDULES_PATH,
  questionIntakeEventPath,
  questionIntakeSchedulesPath,
  questionIntakeSchedulePath,
  questionIntakeScheduleTokensPath,
  questionIntakeTokenPath,
  glEventConfigPath,
  glApplicationsPath,
  glAssignmentsPath,
  renderEventPath
} from "../../scripts/shared/rtdb-paths.js";
import { buildEventList } from "../lib/event-list.js";
import { buildEventCleanupUpdates } from "../lib/event-cleanup.js";

const valueOf = (snapshot) => (snapshot.exists() ? snapshot.val() : null);

/** イベントの一覧（日程つき）を読みます */
export async function fetchEventList() {
  const [events, schedules] = await Promise.all([
    get(ref(database, QUESTION_INTAKE_EVENTS_PATH)),
    get(ref(database, QUESTION_INTAKE_SCHEDULES_PATH))
  ]);
  return buildEventList(valueOf(events), valueOf(schedules));
}

/** イベント名を確かめて整えます。空なら投げる */
function requireEventName(name) {
  const trimmed = normalizeKey(name || "");
  if (!trimmed) {
    throw new Error("イベント名を入力してください。");
  }
  return trimmed;
}

/**
 * イベントを追加します。
 * @param {string} name
 * @param {Iterable<string>} existingIds 今あるイベントの ID（重ならない ID を作るため）
 * @returns {Promise<string>} 追加したイベントの ID
 */
export async function createEvent(name, existingIds = []) {
  const trimmed = requireEventName(name);
  const taken = new Set(existingIds);
  let eventId = generateShortId("evt_");
  while (taken.has(eventId)) {
    eventId = generateShortId("evt_");
  }
  const now = Date.now();
  await set(ref(database, questionIntakeEventPath(eventId)), { name: trimmed, createdAt: now, updatedAt: now });
  return eventId;
}

/** イベントの名前を変えます */
export async function renameEvent(eventId, name) {
  const trimmed = requireEventName(name);
  if (!eventId) {
    throw new Error("イベントIDが不明です。");
  }
  await update(ref(database), {
    [`${questionIntakeEventPath(eventId)}/name`]: trimmed,
    [`${questionIntakeEventPath(eventId)}/updatedAt`]: Date.now()
  });
}

/**
 * イベントと、その日程・質問フォームのリンクを削除し、ほかの場所に残るデータ（GL・割り当て・質問・質問の状態・表示用データ）も消します。
 * 日程とリンクは、ルールに合わせて子の場所ごとに消す。
 * @param {string} eventId
 * @returns {Promise<{ cleanedUp: boolean }>} cleanedUp：ほかの場所のデータもすべて消せたか（イベント本体は消えている）
 */
export async function deleteEvent(eventId) {
  const id = String(eventId || "").trim();
  // 空だとルートへの書き込みになる
  if (!id) {
    throw new Error("イベントIDが不明です。");
  }
  const [schedules, scheduleTokens] = await Promise.all([
    get(ref(database, questionIntakeSchedulesPath(id))),
    get(ref(database, questionIntakeScheduleTokensPath(id)))
  ]);
  const schedulesBranch = valueOf(schedules) || {};
  const tokensBranch = valueOf(scheduleTokens);
  const tokens = (tokensBranch && typeof tokensBranch === "object" ? Object.values(tokensBranch) : [])
    .map((token) => String(token || "").trim())
    .filter(Boolean);

  const updates = {
    [questionIntakeEventPath(id)]: null,
    [questionIntakeScheduleTokensPath(id)]: null
  };
  Object.keys(typeof schedulesBranch === "object" ? schedulesBranch : {}).forEach((scheduleId) => {
    const trimmed = String(scheduleId || "").trim();
    if (trimmed) updates[questionIntakeSchedulePath(id, trimmed)] = null;
  });
  tokens.forEach((token) => {
    updates[questionIntakeTokenPath(token)] = null;
  });
  await update(ref(database), updates);
  return { cleanedUp: await deleteEventRelatedData(id, tokens) };
}

/** イベント本体を消したあとで、ほかの場所に残るデータを消します。失敗しても投げず false を返す */
async function deleteEventRelatedData(eventId, questionTokens) {
  try {
    const [glConfig, glApplications, glAssignments, renderBranch, normalQuestions] = await Promise.all([
      get(ref(database, glEventConfigPath(eventId))),
      get(ref(database, glApplicationsPath(eventId))),
      get(ref(database, glAssignmentsPath(eventId))),
      get(ref(database, renderEventPath(eventId))),
      questionTokens.length ? getNormalQuestionsByTokens(questionTokens) : Promise.resolve(null)
    ]);
    await update(
      ref(database),
      buildEventCleanupUpdates({
        eventId,
        glConfig: valueOf(glConfig),
        glApplications: valueOf(glApplications),
        glAssignments: valueOf(glAssignments),
        renderBranch: valueOf(renderBranch),
        questionTokens,
        normalQuestions
      })
    );
    return true;
  } catch (error) {
    console.error("イベントの関連データを削除できませんでした", { eventId, error });
    return false;
  }
}
