// gl-form.js: GL 応募フォームの Realtime Database とのやり取りをまとめます。
// 画面（GlForm.vue）は、ここが返す結果を表示するだけにします。
// データベースの関数（ref・get・push・set）は引数で受け取るため、Firebase なしでテストできます。
import { parseTimestamp, parseFaculties, parseSchedules } from "../lib/gl-form-utils.js";
import { ensureString } from "../../scripts/shared/text.js";
import {
  isUsableKey,
  GL_FACULTY_CATALOG_PATH,
  glSlugIndexPath,
  glEventConfigPath,
  glApplicationsPath,
  questionIntakeSchedulesPath,
  questionIntakeEventPath
} from "../../scripts/shared/rtdb-paths.js";

/**
 * @typedef {Object} GlFormContext
 * @property {"ready"} status
 * @property {string} slug
 * @property {string} eventId
 * @property {string} eventName
 * @property {number} startAt 受付開始（ミリ秒。未設定なら 0）
 * @property {number} endAt 受付終了（ミリ秒。未設定なら 0）
 * @property {Array<Record<string, unknown>>} faculties
 * @property {Array<Record<string, unknown>>} schedules
 */

/**
 * @typedef {Object} GlFormUnavailable
 * @property {"missing-link" | "invalid-link" | "unknown-event" | "not-started" | "ended"} status
 * @property {string} message 利用者に見せる案内
 */

const UNAVAILABLE_MESSAGES = {
  "missing-link": "このフォームには、運営から案内されたリンクからアクセスしてください。",
  "invalid-link": "募集が終了したか、URLが無効です。運営までお問い合わせください。",
  "unknown-event": "イベント情報を特定できませんでした。運営までお問い合わせください。",
  "not-started": "まだ募集開始前です。募集開始までお待ちください。",
  ended: "募集期間が終了しました。運営までお問い合わせください。"
};

const unavailable = (status) => ({ status, message: UNAVAILABLE_MESSAGES[status] });

/** 募集 URL の ?evt= から slug を取り出します（無ければ空） */
export function readGlFormSlug(search = "") {
  return ensureString(new URLSearchParams(search || "").get("evt"));
}

/**
 * 応募フォームの入力から、保存する中身を作ります。学部の下の所属は、いちばん下の段を department にする。
 * 空の性別と備考は保存しない。作った日時・更新した日時は timestamp（serverTimestamp() など）を入れる。
 * @param {{
 *   eventId: string,
 *   slug: string,
 *   timestamp: unknown,
 *   fields: {
 *     name?: string, phonetic?: string, grade?: string, gender?: string, faculty?: string, email?: string,
 *     club?: string, note?: string, shifts?: Record<string, boolean>, privacyConsent?: boolean,
 *     academicPath?: Array<{ label?: string, value?: string, displayLabel?: string, isCustom?: boolean }>
 *   }
 * }} params
 */
export function buildGlApplicationPayload({ eventId, slug, timestamp, fields }) {
  const path = Array.isArray(fields.academicPath) ? fields.academicPath : [];
  const departmentSegment = path[path.length - 1];
  const payload = {
    name: ensureString(fields.name),
    phonetic: ensureString(fields.phonetic),
    grade: ensureString(fields.grade),
    gender: ensureString(fields.gender),
    faculty: ensureString(fields.faculty),
    department: ensureString(departmentSegment?.value),
    academicPath: path
      .map((segment) => ({
        label: ensureString(segment.label),
        value: ensureString(segment.value),
        display: ensureString(segment.displayLabel ?? segment.value),
        isCustom: Boolean(segment.isCustom)
      }))
      .filter((segment) => segment.value),
    email: ensureString(fields.email),
    club: ensureString(fields.club),
    note: ensureString(fields.note),
    shifts: fields.shifts || {},
    eventId,
    slug,
    createdAt: timestamp,
    updatedAt: timestamp
  };
  if (fields.privacyConsent) {
    payload.privacyConsent = true;
  }
  if (!payload.note) {
    delete payload.note;
  }
  if (!payload.gender) {
    delete payload.gender;
  }
  return payload;
}

/**
 * 募集 URL の slug から、フォームに必要な情報を読み込みます。
 * 受付期間外・リンクが無効などで応募できない場合は、理由（status）と案内（message）を返します。
 * 学部の一覧・日程の GL 募集の有無・イベント名は、読めなくてもフォームは出せるため、既定値で続けます。
 * @param {{
 *   database: unknown,
 *   slug: string,
 *   ops: { ref: Function, get: Function },
 *   now?: number,
 *   logger?: Pick<Console, "warn" | "error">
 * }} params
 * @returns {Promise<GlFormContext | GlFormUnavailable>}
 */
export async function loadGlFormContext({ database, slug, ops, now = Date.now(), logger = console }) {
  const { ref, get } = ops;
  const normalizedSlug = ensureString(slug);
  if (!normalizedSlug) {
    return unavailable("missing-link");
  }
  if (!isUsableKey(normalizedSlug)) {
    // データベースのキーに使えない文字を含むリンク
    return unavailable("invalid-link");
  }
  const slugSnap = await get(ref(database, glSlugIndexPath(normalizedSlug)));
  if (!slugSnap.exists()) {
    return unavailable("invalid-link");
  }
  const eventId = ensureString(slugSnap.val());
  if (!isUsableKey(eventId)) {
    return unavailable("unknown-event");
  }

  const configSnap = await get(ref(database, glEventConfigPath(eventId)));
  const config = configSnap.val() || {};
  const startAt = parseTimestamp(config.startAt);
  const endAt = parseTimestamp(config.endAt);
  if (startAt && now < startAt) {
    return unavailable("not-started");
  }
  if (endAt && now > endAt) {
    return unavailable("ended");
  }

  let catalogFaculties = [];
  try {
    const catalogSnap = await get(ref(database, GL_FACULTY_CATALOG_PATH));
    if (catalogSnap.exists()) {
      catalogFaculties = parseFaculties(catalogSnap.val()?.faculties || []);
    }
  } catch (error) {
    logger.error("Failed to fetch faculty catalog:", error);
  }
  const faculties = catalogFaculties.length > 0 ? catalogFaculties : parseFaculties(config.faculties || []);

  let schedules = [];
  for (const source of [config.schedules, config.scheduleSummary, config.scheduleOptions]) {
    schedules = parseSchedules(source);
    if (schedules.length) {
      break;
    }
  }
  if (schedules.length > 0) {
    try {
      const schedulesSnap = await get(ref(database, questionIntakeSchedulesPath(eventId)));
      if (schedulesSnap.exists()) {
        const schedulesData = schedulesSnap.val() || {};
        schedules = schedules.map((schedule) => {
          const scheduleData = schedulesData[schedule.id];
          return scheduleData && typeof scheduleData === "object"
            ? { ...schedule, recruitGl: scheduleData.recruitGl !== false }
            : schedule;
        });
      }
    } catch (error) {
      logger.warn("Failed to fetch schedule recruitGl info, using defaults", error);
    }
  }

  let eventName = eventId;
  try {
    const eventSnap = await get(ref(database, questionIntakeEventPath(eventId)));
    if (eventSnap.exists()) {
      eventName = ensureString(eventSnap.val()?.name || eventId);
    }
  } catch (error) {
    logger.warn("Failed to fetch event name, using eventId as fallback", error);
  }

  return { status: "ready", slug: normalizedSlug, eventId, eventName, startAt, endAt, faculties, schedules };
}

/**
 * GL の応募を保存します（glIntake/applications/{eventId}/{自動のID}）。
 * @param {{ database: unknown, eventId: string, payload: Record<string, unknown>, ops: { ref: Function, push: Function, set: Function } }} params
 * @returns {Promise<string>} 保存した応募のID
 */
export async function submitGlApplication({ database, eventId, payload, ops }) {
  const { ref, push, set } = ops;
  const normalizedEventId = ensureString(eventId);
  if (!normalizedEventId) {
    throw new Error("イベント情報を特定できませんでした。");
  }
  const recordRef = push(ref(database, glApplicationsPath(normalizedEventId)));
  await set(recordRef, payload);
  return recordRef.key;
}
