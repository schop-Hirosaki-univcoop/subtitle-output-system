// question-csv.js: 通常質問を CSV に書き出すときの、選び方・中身・ファイル名です（Vue も DOM も Firebase も使わない）。
import { normalizeScheduleId } from "../../scripts/shared/channel-paths.js";
import { isPickUpQuestion } from "./question-list-model.js";

function encodeCsvValue(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 行の並びを CSV の文にします（改行は CRLF） */
export function createCsvContent(rows) {
  return rows.map((row) => row.map(encodeCsvValue).join(",")).join("\r\n");
}

const COLUMNS = [
  ["UID", (item) => item.UID],
  ["参加者ID", (item) => item["参加者ID"]],
  ["ラジオネーム", (item) => item["ラジオネーム"]],
  ["質問・お悩み", (item) => item["質問・お悩み"]],
  ["ジャンル", (item) => item["ジャンル"]],
  ["班番号", (item) => item["班番号"]],
  ["イベントID", (item) => item["イベントID"]],
  ["イベント名", (item) => item["イベント名"]],
  ["日程ID", (item) => item["日程ID"]],
  ["日程表示", (item) => item["日程表示"]],
  ["開始日時", (item) => item["開始日時"]],
  ["終了日時", (item) => item["終了日時"]],
  ["回答状況", (item) => (item["回答済"] ? "回答済" : "未回答")]
];

/** 見出しの行と、質問ごとの行 */
export function buildNormalQuestionCsvRows(records) {
  return [COLUMNS.map(([label]) => label)].concat(records.map((item) => COLUMNS.map(([, read]) => read(item))));
}

/** 日程のキーから、イベント・日程の ID（日程の情報にあれば、そちらを使う） */
export function scheduleKeyParts(scheduleKey, scheduleMetadata) {
  const key = String(scheduleKey || "").trim();
  const meta = key && scheduleMetadata instanceof Map ? scheduleMetadata.get(key) : null;
  if (meta) {
    return {
      eventId: String(meta.eventId || "").trim(),
      scheduleId: String(normalizeScheduleId(meta.scheduleId || "") || meta.scheduleId || "").trim()
    };
  }
  const [eventPart = "", schedulePart = ""] = key.includes("::") ? key.split("::") : ["", key];
  return { eventId: eventPart.trim(), scheduleId: String(normalizeScheduleId(schedulePart || "") || schedulePart || "").trim() };
}

/** ファイル名（イベント全体なら all_schedules） */
export function buildNormalQuestionFilename({ scope, answered, eventId, scheduleId }) {
  const status = answered ? "answered" : "unanswered";
  const safeEvent = String(eventId || "event").trim() || "event";
  if (scope === "event") return `${safeEvent}_normal_questions_${status}_all_schedules.csv`;
  const safeSchedule = String(scheduleId || "schedule").trim() || "schedule";
  return `${safeEvent}_${safeSchedule}_normal_questions_${status}.csv`;
}

/**
 * 書き出す通常質問（回答済み・未回答のどちらか。新しい順）。
 * @param {object[]} allQuestions
 * @param {{ scope: "event" | "schedule", eventId: string, scheduleKey: string, answered: boolean }} options
 */
export function selectCsvQuestions(allQuestions, { scope, eventId, scheduleKey, answered }) {
  const normal = (Array.isArray(allQuestions) ? allQuestions : []).filter((item) => !isPickUpQuestion(item));
  const inScope =
    scope === "event"
      ? normal.filter((item) => String(item["イベントID"] || "").trim() === eventId)
      : normal.filter((item) => String(item.__scheduleKey ?? item["日程"] ?? "").trim() === scheduleKey);
  return inScope.filter((item) => Boolean(item["回答済"]) === answered).sort((a, b) => Number(b.__ts || 0) - Number(a.__ts || 0));
}
