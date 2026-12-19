// question-links.js: 日程ごとの質問フォームの共通リンク（token）の発行です。仕組みは scripts/shared/question-links.js。
import { database, ref, get, update, getScheduleTokenRef } from "../../scripts/shared/firebase/client.js";
import { ensureString } from "../../scripts/shared/text.js";
import { questionIntakeTokenPath, questionIntakeScheduleTokenPath } from "../../scripts/shared/rtdb-paths.js";
import { generateQuestionToken, buildSharedTokenRecord, isUsableSharedToken } from "../../scripts/shared/question-links.js";

/**
 * 日程の共通リンクの token を返します。無ければ（または使えなければ）発行します。
 * token の記録と日程からの参照は1回で書く（片方だけ残らないように）。
 * @returns {Promise<string>}
 */
export async function ensureScheduleToken(eventId, scheduleId) {
  const event = ensureString(eventId);
  const schedule = ensureString(scheduleId);
  if (!event || !schedule) {
    throw new Error("イベントと日程を選択してください。");
  }
  const now = Date.now();
  const pointer = await get(getScheduleTokenRef(event, schedule));
  const existing = ensureString(pointer.exists() ? pointer.val() : "");
  if (existing) {
    const record = await get(ref(database, questionIntakeTokenPath(existing)));
    if (isUsableSharedToken(record.exists() ? record.val() : null, { eventId: event, scheduleId: schedule, now })) {
      return existing;
    }
  }
  const token = generateQuestionToken();
  await update(ref(database), {
    [questionIntakeTokenPath(token)]: buildSharedTokenRecord({ eventId: event, scheduleId: schedule, now }),
    [questionIntakeScheduleTokenPath(event, schedule)]: token
  });
  return token;
}
