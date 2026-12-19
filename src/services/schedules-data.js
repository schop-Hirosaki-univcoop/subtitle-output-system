// schedules-data.js: 日程の追加・更新・削除（Realtime Database）です。値は src/lib/schedule-form.js で整えたもの。
import { database, ref, get, update, getNormalQuestionsByTokens } from "../../scripts/shared/firebase/client.js";
import { generateShortId } from "../../scripts/shared/admin-utils.js";
import {
  questionIntakeEventPath,
  questionIntakeSchedulePath,
  questionIntakeScheduleTokenPath,
  questionIntakeTokenPath,
  activeSchedulePath,
  glScheduleAssignmentsPath
} from "../../scripts/shared/rtdb-paths.js";
import { buildScheduleCleanupUpdates } from "../lib/event-cleanup.js";

const requireId = (value, message) => {
  const id = String(value || "").trim();
  // 空だとルートへの書き込みになる
  if (!id) throw new Error(message);
  return id;
};

/**
 * 日程を追加します。日程とイベントの更新日時は1回で書く（片方だけ書かれた状態を残さない）。
 * @param {string} eventId
 * @param {ReturnType<import("../lib/schedule-form.js").resolveScheduleFormValues>} values
 * @param {Iterable<string>} existingIds 今ある日程の ID
 * @returns {Promise<string>} 追加した日程の ID
 */
export async function createSchedule(eventId, values, existingIds = []) {
  const id = requireId(eventId, "イベントを選択してください。");
  const taken = new Set(existingIds);
  let scheduleId = generateShortId("sch_");
  while (taken.has(scheduleId)) {
    scheduleId = generateShortId("sch_");
  }
  const now = Date.now();
  await update(ref(database), {
    [questionIntakeSchedulePath(id, scheduleId)]: {
      label: values.label,
      location: values.location,
      date: values.date,
      startAt: values.startValue,
      endAt: values.endValue,
      recruitGl: values.recruitGl,
      createdAt: now,
      updatedAt: now
    },
    [`${questionIntakeEventPath(id)}/updatedAt`]: now
  });
  return scheduleId;
}

/** 日程を更新します（作った日時は残す） */
export async function updateSchedule(eventId, scheduleId, values) {
  const id = requireId(eventId, "イベントを選択してください。");
  const sid = requireId(scheduleId, "日程IDが不明です。");
  const now = Date.now();
  const path = questionIntakeSchedulePath(id, sid);
  await update(ref(database), {
    [`${path}/label`]: values.label,
    [`${path}/location`]: values.location,
    [`${path}/date`]: values.date,
    [`${path}/startAt`]: values.startValue,
    [`${path}/endAt`]: values.endValue,
    [`${path}/recruitGl`]: values.recruitGl,
    [`${path}/updatedAt`]: now,
    [`${questionIntakeEventPath(id)}/updatedAt`]: now
  });
}

/**
 * 日程と、その質問フォームのリンクを削除し、ほかの場所に残るデータ（表示用データ・GL の割り当て・質問・質問の状態）も消します。
 * @returns {Promise<{ cleanedUp: boolean }>} cleanedUp：ほかの場所のデータもすべて消せたか（日程は消えている）
 */
export async function deleteSchedule(eventId, scheduleId) {
  const id = requireId(eventId, "イベントを選択してください。");
  const sid = requireId(scheduleId, "日程IDが不明です。");
  const tokenSnapshot = await get(ref(database, questionIntakeScheduleTokenPath(id, sid)));
  const token = tokenSnapshot.exists() ? String(tokenSnapshot.val() || "").trim() : "";
  const updates = {
    [questionIntakeSchedulePath(id, sid)]: null,
    [questionIntakeScheduleTokenPath(id, sid)]: null,
    [`${questionIntakeEventPath(id)}/updatedAt`]: Date.now()
  };
  if (token) {
    updates[questionIntakeTokenPath(token)] = null;
  }
  await update(ref(database), updates);
  return { cleanedUp: await deleteScheduleRelatedData(id, sid, token ? [token] : []) };
}

/** 日程本体を消したあとで、ほかの場所に残るデータを消します。失敗しても投げず false を返す */
async function deleteScheduleRelatedData(eventId, scheduleId, questionTokens) {
  try {
    const [activeSchedule, glAssignments, normalQuestions] = await Promise.all([
      get(ref(database, activeSchedulePath(eventId))),
      get(ref(database, glScheduleAssignmentsPath(eventId, scheduleId))),
      questionTokens.length ? getNormalQuestionsByTokens(questionTokens) : Promise.resolve(null)
    ]);
    await update(
      ref(database),
      buildScheduleCleanupUpdates({
        eventId,
        scheduleId,
        activeSchedule: activeSchedule.exists() ? activeSchedule.val() : null,
        glAssignments: glAssignments.exists() ? glAssignments.val() : null,
        questionTokens,
        normalQuestions
      })
    );
    return true;
  } catch (error) {
    console.error("日程の関連データを削除できませんでした", { eventId, scheduleId, error });
    return false;
  }
}
