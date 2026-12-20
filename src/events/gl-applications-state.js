// gl-applications-state.js: GL リストの「応募一覧」（GlApplications.vue）の状態です。
// src/events/gl-panel.js が中身を作って入れ、Vue が描きます。
// 一覧の中身は大きくなるので、Vue に深く見張らせない（shallowReactive。中身は丸ごと入れ替える）。
// 行ごとに中身の署名（signature）を持たせ、GlApplications.vue は署名が変わった行だけを描き直す（v-memo）。
// 班割当を1つ変えるたびに、すべての行の選択肢を書き直して重かったため。
import { shallowReactive, inject } from "vue";
import {
  ASSIGNMENT_VALUE_ABSENT,
  ASSIGNMENT_VALUE_STAFF,
  ASSIGNMENT_VALUE_UNAVAILABLE,
  ASSIGNMENT_BUCKET_UNASSIGNED,
  ASSIGNMENT_BUCKET_ABSENT,
  ASSIGNMENT_BUCKET_STAFF,
  ASSIGNMENT_BUCKET_UNAVAILABLE,
  INTERNAL_ROLE_OPTIONS,
  getScheduleTeams,
  determineGradeBadgeVariant,
  resolveScheduleResponseValue,
  determineScheduleResponseVariant,
  formatAssignmentUpdatedLabel,
  buildAcademicPathText,
  buildAssignmentOptionsForApplication,
  resolveEffectiveAssignmentValue,
  isApplicantAvailableForSchedule
} from "../lib/gl-utils.js";

export const GL_APPLICATIONS_KEY = Symbol("gl-applications-actions");

export const GL_SOURCE_FILTERS = [
  { value: "all", label: "すべて" },
  { value: "external", label: "外部" },
  { value: "internal", label: "内部" }
];
export const GL_ROLE_FILTERS = [{ value: "all", label: "すべて" }, ...INTERNAL_ROLE_OPTIONS.map((role) => ({ value: role, label: role }))];
export const GL_BUCKET_FILTERS = [
  { value: "all", label: "すべて" },
  { value: "unassigned", label: "未割当" },
  { value: "assigned", label: "班割当のみ" },
  { value: "absent", label: "欠席" },
  { value: "staff", label: "運営待機" }
];

export const glApplicationsState = shallowReactive({
  hasEvent: false,
  loading: false,
  sourceFilter: "all",
  roleFilter: "all",
  bucketFilter: "all",
  /** 見出しの下の知らせ（内部スタッフを追加・更新・削除したときなど） */
  notice: { message: "", variant: "info" },
  /** 増やすと、署名が同じ行も描き直す（班割当の保存に失敗したとき、選んだままの欄を元に戻すため） */
  redraw: 0,
  /** 応募者ごとの表：{ schedules, rows }（「応募一覧」のタブを開いているときだけ作る） */
  matrix: { schedules: [], rows: [] }
});

/** 文字列にする（前後の空白は残す。応募者が書いたままを出すため） */
const toText = (value) => (typeof value === "string" ? value : value == null ? "" : String(value));

/** 割り当ての値を、一覧の「どの列に入るか」に変えます。 */
export function resolveAssignmentBucket(value, available) {
  if (value === ASSIGNMENT_VALUE_ABSENT) return ASSIGNMENT_BUCKET_ABSENT;
  if (value === ASSIGNMENT_VALUE_STAFF) return ASSIGNMENT_BUCKET_STAFF;
  if (value === ASSIGNMENT_VALUE_UNAVAILABLE) return ASSIGNMENT_BUCKET_UNAVAILABLE;
  if (value) return `team:${value}`;
  if (!available) return ASSIGNMENT_BUCKET_UNAVAILABLE;
  return ASSIGNMENT_BUCKET_UNASSIGNED;
}

/** 「表示」の絞り込みに合うかを決める関数を作ります。 */
export function createBucketMatcher(filter) {
  if (filter === "unassigned") return (bucket) => bucket === ASSIGNMENT_BUCKET_UNASSIGNED;
  if (filter === "assigned") return (bucket) => bucket.startsWith("team:");
  if (filter === "absent") return (bucket) => bucket === ASSIGNMENT_BUCKET_ABSENT;
  if (filter === "staff") return (bucket) => bucket === ASSIGNMENT_BUCKET_STAFF;
  return () => true;
}

/** 割り当てから、見た目の状態（班・欠席など）を決めます。 */
function resolveAssignmentStatusKey(value, available) {
  if (value === ASSIGNMENT_VALUE_ABSENT) return "absent";
  if (value === ASSIGNMENT_VALUE_STAFF) return "staff";
  if (value === ASSIGNMENT_VALUE_UNAVAILABLE) return "unavailable";
  if (value) return "team";
  if (!available) return "unavailable";
  return "pending";
}

const scheduleTitle = (schedule) => toText(schedule.label) || toText(schedule.date) || schedule.id || "日程";

/**
 * 応募者1人・日程1つの割り当ての情報（表のマス）。
 */
function describeAssignment({ application, schedule, assignment, teams, matchesFilter }) {
  const value = resolveEffectiveAssignmentValue(application, assignment);
  const available = isApplicantAvailableForSchedule(application, schedule.id);
  const bucket = resolveAssignmentBucket(value, available);
  const status = resolveAssignmentStatusKey(value, available);
  return {
    key: `${application.id}:${schedule.id}`,
    glId: application.id,
    scheduleId: schedule.id,
    value,
    bucket,
    matches: matchesFilter(bucket),
    status,
    teamId: status === "team" ? value : "",
    options: buildAssignmentOptionsForApplication(application, teams),
    updatedLabel: formatAssignmentUpdatedLabel(assignment)
  };
}

function describeApplicant(application) {
  const grade = toText(application.grade).trim();
  const sourceType = application.sourceType === "internal" ? "internal" : "external";
  return {
    id: application.id,
    sourceType,
    sourceLabel: sourceType === "internal" ? "内部" : "外部",
    name: toText(application.name) || "(無記入)",
    phonetic: toText(application.phonetic),
    grade,
    gradeVariant: grade ? determineGradeBadgeVariant(grade) : "",
    role: toText(application.role),
    academicPath: buildAcademicPathText(application),
    gender: toText(application.gender),
    email: toText(application.email),
    club: toText(application.club),
    note: toText(application.note)
  };
}

const withValue = (entries) => entries.filter((entry) => entry.value);

/**
 * 応募一覧の表の中身を作ります（Vue も DOM も使わない）。
 * @param {{
 *   schedules: Array<{ id: string, label?: string, date?: string }>,
 *   applications: Array<object>,
 *   getAssignment: (glId: string, scheduleId: string) => object | null,
 *   config: object | null,
 *   sourceFilter?: string, roleFilter?: string, bucketFilter?: string
 * }} input
 * @returns {{ schedules: Array<{ id: string, title: string, date: string }>, rows: Array<object> }}
 */
export function computeGlApplications({
  schedules,
  applications,
  getAssignment,
  config,
  sourceFilter = "all",
  roleFilter = "all",
  bucketFilter = "all"
}) {
  const scheduleList = Array.isArray(schedules) ? schedules : [];
  const matchesFilter = createBucketMatcher(bucketFilter);
  const teamsBySchedule = new Map(scheduleList.map((schedule) => [schedule.id, getScheduleTeams(config || {}, schedule.id)]));
  const lookup = typeof getAssignment === "function" ? getAssignment : () => null;

  const rows = [];
  (Array.isArray(applications) ? applications : []).forEach((application) => {
    if (!application) return;
    const sourceType = application.sourceType === "internal" ? "internal" : "external";
    if (sourceFilter !== "all" && sourceFilter !== sourceType) return;
    if (roleFilter !== "all" && toText(application.role) !== roleFilter) return;
    const cells = scheduleList.map((schedule) => {
      const cell = describeAssignment({
        application,
        schedule,
        assignment: lookup(application.id, schedule.id),
        teams: teamsBySchedule.get(schedule.id) || [],
        matchesFilter
      });
      const response = resolveScheduleResponseValue(application, schedule.id);
      return {
        ...cell,
        scheduleTitle: scheduleTitle(schedule),
        responseText: response.text || "未回答",
        responseVariant: determineScheduleResponseVariant(response.raw, response.text)
      };
    });
    // どの日程も「表示」の絞り込みに合わない人は出さない
    if (!cells.some((cell) => cell.matches)) return;
    const applicant = describeApplicant(application);
    const row = {
      applicant,
      meta: withValue([
        { label: "所属", value: applicant.academicPath },
        { label: "性別", value: applicant.gender },
        { label: "役割", value: applicant.role },
        { label: "メール", value: applicant.email },
        { label: "サークル", value: applicant.club }
      ]),
      cells
    };
    row.signature = JSON.stringify(row);
    rows.push(row);
  });

  return {
    schedules: scheduleList.map((schedule) => ({
      id: schedule.id,
      title: scheduleTitle(schedule),
      date: toText(schedule.date)
    })),
    rows
  };
}

/** 該当する応募が1件も無いか。 */
export function isGlApplicationsEmpty(state) {
  return state.matrix.rows.length === 0;
}

/** @returns {{ setSourceFilter: Function, setRoleFilter: Function, setBucketFilter: Function, assign: Function, print: Function, printStaff: Function, addInternal: Function, editInternal: Function }} */
export function useGlApplicationsActions() {
  return inject(GL_APPLICATIONS_KEY);
}
