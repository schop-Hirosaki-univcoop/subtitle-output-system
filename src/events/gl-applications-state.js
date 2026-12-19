// gl-applications-state.js: GL リストの「応募一覧」（GlApplications.vue）の状態です。
// GlToolManager が syncGlApplications で中身を作って入れ、Vue が描きます。
// 一覧の中身は大きくなるので、Vue に深く見張らせない（shallowReactive。中身は丸ごと入れ替える）。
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
  buildScheduleBuckets,
  determineGradeBadgeVariant,
  resolveScheduleResponseValue,
  determineScheduleResponseVariant,
  formatAssignmentUpdatedLabel,
  buildAcademicPathText,
  buildAssignmentOptionsForApplication,
  resolveEffectiveAssignmentValue,
  isApplicantAvailableForSchedule
} from "../../scripts/events/panels/gl-utils.js";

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
export const GL_VIEWS = [
  { value: "schedule", label: "日程別" },
  { value: "applicant", label: "応募者別" }
];

export const glApplicationsState = shallowReactive({
  hasEvent: false,
  loading: false,
  /** "schedule"（日程別）か "applicant"（応募者別） */
  view: "schedule",
  sourceFilter: "all",
  roleFilter: "all",
  bucketFilter: "all",
  /** 見出しの下の知らせ（内部スタッフを追加・更新・削除したときなど） */
  notice: { message: "", variant: "info" },
  /** 日程別：{ sections, visibleCount }（日程別を表示しているときだけ作る） */
  board: { sections: [], visibleCount: 0 },
  /** 応募者別：{ schedules, rows }（応募者別を表示しているときだけ作る） */
  matrix: { schedules: [], rows: [] }
});

const ensureString = (value) => (typeof value === "string" ? value : value == null ? "" : String(value));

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
export function resolveAssignmentStatusKey(value, available) {
  if (value === ASSIGNMENT_VALUE_ABSENT) return "absent";
  if (value === ASSIGNMENT_VALUE_STAFF) return "staff";
  if (value === ASSIGNMENT_VALUE_UNAVAILABLE) return "unavailable";
  if (value) return "team";
  if (!available) return "unavailable";
  return "pending";
}

const scheduleTitle = (schedule) => ensureString(schedule.label) || ensureString(schedule.date) || schedule.id || "日程";

/**
 * 応募者1人・日程1つの割り当ての情報（日程別のカードと応募者別のマスで共通）。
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
  const grade = ensureString(application.grade).trim();
  const sourceType = application.sourceType === "internal" ? "internal" : "external";
  return {
    id: application.id,
    sourceType,
    sourceLabel: sourceType === "internal" ? "内部" : "外部",
    name: ensureString(application.name) || "(無記入)",
    phonetic: ensureString(application.phonetic),
    grade,
    gradeVariant: grade ? determineGradeBadgeVariant(grade) : "",
    role: ensureString(application.role),
    academicPath: buildAcademicPathText(application),
    gender: ensureString(application.gender),
    email: ensureString(application.email),
    club: ensureString(application.club),
    note: ensureString(application.note)
  };
}

const withValue = (entries) => entries.filter((entry) => entry.value);

/**
 * 応募一覧の中身を作ります（Vue も DOM も使わない）。表示している方の見え方だけを作る。
 * @param {{
 *   schedules: Array<{ id: string, label?: string, date?: string }>,
 *   applications: Array<object>,
 *   getAssignment: (glId: string, scheduleId: string) => object | null,
 *   config: object | null,
 *   view: "schedule" | "applicant" | "internal",
 *   sourceFilter?: string, roleFilter?: string, bucketFilter?: string
 * }} input
 */
export function computeGlApplications({
  schedules,
  applications,
  getAssignment,
  config,
  view,
  sourceFilter = "all",
  roleFilter = "all",
  bucketFilter = "all"
}) {
  const scheduleList = Array.isArray(schedules) ? schedules : [];
  const matchesFilter = createBucketMatcher(bucketFilter);
  const teamsBySchedule = new Map(scheduleList.map((schedule) => [schedule.id, getScheduleTeams(config || {}, schedule.id)]));
  const lookup = typeof getAssignment === "function" ? getAssignment : () => null;

  // 応募者×日程の割り当ては、1回だけ求めて使い回す
  const visible = [];
  (Array.isArray(applications) ? applications : []).forEach((application) => {
    if (!application) return;
    const sourceType = application.sourceType === "internal" ? "internal" : "external";
    if (sourceFilter !== "all" && sourceFilter !== sourceType) return;
    if (roleFilter !== "all" && ensureString(application.role) !== roleFilter) return;
    const cells = scheduleList.map((schedule) =>
      describeAssignment({
        application,
        schedule,
        assignment: lookup(application.id, schedule.id),
        teams: teamsBySchedule.get(schedule.id) || [],
        matchesFilter
      })
    );
    if (!cells.some((cell) => cell.matches)) return;
    visible.push({ application, cells });
  });

  const result = {
    board: { sections: [], visibleCount: 0 },
    matrix: { schedules: [], rows: [] }
  };

  if (view === "schedule") {
    let total = 0;
    result.board.sections = scheduleList.map((schedule, index) => {
      const teams = teamsBySchedule.get(schedule.id) || [];
      const columns = new Map(buildScheduleBuckets(teams).map((column) => [column.key, { ...column, entries: [] }]));
      let count = 0;
      visible.forEach(({ application, cells }) => {
        const cell = cells[index];
        if (!cell.matches) return;
        let column = columns.get(cell.bucket);
        if (!column && cell.bucket.startsWith("team:")) {
          // 設定に無い班に割り当てられている人の列を足す
          const teamId = cell.bucket.slice("team:".length);
          column = { key: cell.bucket, label: teamId || "班", type: "team", teamId, entries: [] };
          columns.set(cell.bucket, column);
        }
        if (!column) return;
        const applicant = describeApplicant(application);
        column.entries.push({
          ...cell,
          applicant,
          info: withValue([
            { label: "所属", value: applicant.academicPath },
            { label: "性別", value: applicant.gender },
            { label: "役割", value: applicant.role },
            { label: "サークル", value: applicant.club }
          ])
        });
        count += 1;
      });
      total += count;
      return {
        id: schedule.id,
        title: scheduleTitle(schedule),
        date: ensureString(schedule.date),
        count,
        columns: Array.from(columns.values())
      };
    });
    result.board.visibleCount = total;
  }

  if (view === "applicant") {
    result.matrix.schedules = scheduleList.map((schedule) => ({
      id: schedule.id,
      title: scheduleTitle(schedule),
      date: ensureString(schedule.date)
    }));
    result.matrix.rows = visible.map(({ application, cells }) => {
      const applicant = describeApplicant(application);
      return {
        applicant,
        meta: withValue([
          { label: "所属", value: applicant.academicPath },
          { label: "性別", value: applicant.gender },
          { label: "役割", value: applicant.role },
          { label: "メール", value: applicant.email },
          { label: "サークル", value: applicant.club }
        ]),
        cells: cells.map((cell, index) => {
          const response = resolveScheduleResponseValue(application, scheduleList[index].id);
          return {
            ...cell,
            scheduleTitle: scheduleTitle(scheduleList[index]),
            responseText: response.text || "未回答",
            responseVariant: determineScheduleResponseVariant(response.raw, response.text)
          };
        })
      };
    });
  }

  return result;
}

/** 表示中の見え方で、該当する応募が1件も無いか。 */
export function isGlApplicationsEmpty(state) {
  if (state.view === "applicant") return state.matrix.rows.length === 0;
  return state.board.visibleCount === 0;
}

/** @returns {{ setView: Function, setSourceFilter: Function, setRoleFilter: Function, setBucketFilter: Function, assign: Function, print: Function, printStaff: Function, addInternal: Function, editInternal: Function }} */
export function useGlApplicationsActions() {
  return inject(GL_APPLICATIONS_KEY);
}
