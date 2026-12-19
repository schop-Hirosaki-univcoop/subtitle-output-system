// gl-data.js: GL リストの読み書きです（募集設定・応募・割り当て。Realtime Database）。
// 届いた値の形を整える関数は src/lib/gl-utils.js。
import {
  database,
  ref,
  onValue,
  get,
  set,
  push,
  update,
  serverTimestamp,
  getGlEventConfigRef,
  getGlApplicationsRef,
  getGlAssignmentsRef
} from "../../scripts/shared/firebase/client.js";
import { ensureString } from "../../scripts/shared/text.js";
import {
  glEventConfigPath,
  glSlugIndexPath,
  glApplicationsPath,
  glApplicationPath,
  glAssignmentPath
} from "../../scripts/shared/rtdb-paths.js";
import { buildGlApplicationCleanupUpdates } from "../lib/event-cleanup.js";
import {
  normalizeGlConfig,
  normalizeApplications,
  normalizeAssignmentSnapshot,
  resolveAssignmentStatus,
  sanitizeScheduleEntries,
  buildScheduleConfigMap
} from "../lib/gl-utils.js";

const requireEventId = (eventId) => {
  const id = ensureString(eventId);
  if (!id) throw new Error("イベントを選択してください。");
  return id;
};

/** 募集設定を購読します（整えた形で渡す）。止める関数を返す */
export function watchGlConfig(eventId, onChange) {
  return onValue(getGlEventConfigRef(eventId), (snapshot) => onChange(normalizeGlConfig(snapshot.val() || {})));
}

/** 応募を購読します（整えた形の配列で渡す） */
export function watchGlApplications(eventId, onChange) {
  return onValue(getGlApplicationsRef(eventId), (snapshot) => onChange(normalizeApplications(snapshot.val() || {})));
}

/** 割り当てを購読します（応募ごとの Map で渡す） */
export function watchGlAssignments(eventId, onChange) {
  return onValue(getGlAssignmentsRef(eventId), (snapshot) => onChange(normalizeAssignmentSnapshot(snapshot.val() || {})));
}

/**
 * 募集設定を保存します。フォームの識別子（slug）は、ほかのイベントが使っていれば保存しない。
 * @param {string} eventId
 * @param {{
 *   slug: string,
 *   startAt: number | null,
 *   endAt: number | null,
 *   faculties: object[],
 *   teams: object[],
 *   scheduleTeams: object,
 *   schedules: object[],
 *   current: ReturnType<typeof normalizeGlConfig> | null
 * }} values schedules：募集する日程（日程の一覧から）。current：今の設定（作った日時・前の slug・案内文を残すため）
 */
export async function saveGlConfig(eventId, { slug, startAt, endAt, faculties, teams, scheduleTeams, schedules, current }) {
  const id = requireEventId(eventId);
  if (slug) {
    const owner = ensureString((await get(ref(database, glSlugIndexPath(slug)))).val());
    if (owner && owner !== id) {
      throw new Error("同じイベントIDが別のGLフォームに割り当てられています。イベント設定を確認してください。");
    }
  }
  const updates = {
    [glEventConfigPath(id)]: {
      slug,
      // 受付期間はルールで確かめるため数値で保存する（未入力なら null で項目を消す）
      startAt: Number.isFinite(startAt) ? startAt : null,
      endAt: Number.isFinite(endAt) ? endAt : null,
      faculties,
      teams,
      defaultTeams: teams,
      scheduleTeams: scheduleTeams && typeof scheduleTeams === "object" ? scheduleTeams : {},
      schedules: buildScheduleConfigMap(sanitizeScheduleEntries(schedules)),
      guidance: ensureString(current?.guidance),
      updatedAt: serverTimestamp(),
      createdAt: current?.createdAt || serverTimestamp(),
      eventId: id
    }
  };
  if (slug) updates[glSlugIndexPath(slug)] = id;
  const previousSlug = ensureString(current?.slug).trim();
  if (previousSlug && previousSlug !== slug) updates[glSlugIndexPath(previousSlug)] = null;
  await update(ref(database), updates);
}

/**
 * 内部スタッフを追加・更新します（応募の1つとして、sourceType を internal にする）。空の項目は書かない。
 * @param {string} eventId
 * @param {{ data: object, existing: { id: string, raw?: object } | null, slug: string }} values existing：更新するときの今の応募
 */
export async function saveInternalApplication(eventId, { data, existing, slug }) {
  const id = requireEventId(eventId);
  if (!data) throw new Error("データが無効です。");
  const target = existing ? ref(database, glApplicationPath(id, existing.id)) : push(ref(database, glApplicationsPath(id)));
  const payload = {
    name: data.name,
    phonetic: data.phonetic,
    email: data.email,
    grade: data.grade,
    gender: data.gender,
    faculty: data.faculty,
    department: data.department,
    academicPath: Array.isArray(data.academicPath) ? data.academicPath : [],
    club: data.club,
    note: data.note,
    shifts: data.shifts,
    sourceType: "internal",
    eventId: id,
    slug,
    createdAt: existing?.raw?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  ["note", "club", "phonetic", "grade", "gender", "department"].forEach((key) => {
    if (!payload[key]) delete payload[key];
  });
  if (!payload.academicPath.length) delete payload.academicPath;
  await set(target, payload);
}

/** 内部スタッフ（応募）を、その割り当てと一緒に削除します */
export async function deleteInternalApplication(eventId, applicationId, assignmentEntry) {
  await update(
    ref(database),
    buildGlApplicationCleanupUpdates({ eventId: requireEventId(eventId), applicationId, assignmentEntry })
  );
}

/**
 * 応募者の、その日程の割り当て（班・欠席など）を書きます。値が空なら消す。
 * @param {string} eventId
 * @param {{ glId: string, scheduleId: string, value: string, user: { uid?: string, displayName?: string, email?: string } | null }} values
 */
export async function applyGlAssignment(eventId, { glId, scheduleId, value, user }) {
  const id = ensureString(eventId);
  if (!id || !glId || !scheduleId) {
    throw new Error("イベント、応募者ID、またはスケジュールIDが無効です。");
  }
  const { status, teamId } = resolveAssignmentStatus(value);
  const path = glAssignmentPath(id, scheduleId, glId);
  await update(ref(database), {
    [path]:
      !status && !teamId
        ? null
        : {
            status,
            teamId,
            updatedAt: serverTimestamp(),
            updatedByUid: ensureString(user?.uid),
            updatedByName: ensureString(user?.displayName) || ensureString(user?.email)
          }
  });
}
