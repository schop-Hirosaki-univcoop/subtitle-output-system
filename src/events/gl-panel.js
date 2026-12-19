// gl-panel.js: GL リストのパネル（GlPanel.vue・GlApplications.vue・GlInternalStaffDialog.vue）の動きです。
// - パネルを開いている間だけ、選んでいるイベントの募集設定・応募・割り当てと、学部の一覧を購読する
// - 応募一覧と「日程ごとの班数」の欄は、届いたデータと絞り込みから作る（見張りで作り直す）
// - 読み書きは src/services/gl-data.js、形を整える関数は src/lib/gl-utils.js
import { computed, effectScope, onScopeDispose, shallowReactive, watch, watchEffect } from "vue";
import { onValue, glIntakeFacultyCatalogRef } from "../../scripts/shared/firebase/client.js";
import { ensureString } from "../../scripts/shared/text.js";
import {
  buildGlShiftTablePrintHtml,
  buildStaffPrintHtml,
  formatPrintDateTimeRange,
  logPrintWarn
} from "../../scripts/shared/print-utils.js";
import { normalizeFacultyList } from "../lib/gl-faculty-utils.js";
import {
  parseTeamCount,
  buildSequentialTeams,
  deriveTeamCountFromConfig,
  normalizeScheduleTeamConfig,
  getGradeSortWeight,
  formatAssignmentLabelForPrint,
  resolveScheduleResponseValue,
  buildRenderableSchedules,
  resolveEffectiveAssignmentValue,
  buildAcademicPathText,
  buildStaffPrintGroups,
  buildGlFormUrl,
  getAssignmentForSchedule
} from "../lib/gl-utils.js";
import {
  watchGlConfig,
  watchGlApplications,
  watchGlAssignments,
  saveGlConfig,
  saveInternalApplication,
  deleteInternalApplication,
  applyGlAssignment
} from "../services/gl-data.js";
import { authState } from "./auth-state.js";
import { selectionState, selectedEvent, eventSchedules, activePanel } from "./selection-state.js";
import { openDialog, closeDialog } from "./dialog-state.js";
import { copyText } from "./clipboard.js";
import { glApplicationsState, computeGlApplications } from "./gl-applications-state.js";
import {
  glInternalStaffState,
  buildShiftOptions,
  emptyInternalStaffForm,
  internalStaffFormFromApplication,
  changeFaculty,
  validateInternalStaffForm
} from "./gl-internal-staff-state.js";
import { selectAcademicLevel } from "./academic-path.js";
import { glConfigState, emptyConfigForm, configFormFromConfig, validateConfigForm, overrideTeamCount } from "./gl-config-state.js";

const INTERNAL_STAFF_DIALOG_ID = "gl-internal-staff-dialog";

/** 購読で届いたデータ（中は見張らない。いつも入れ替える） */
const glData = shallowReactive({
  /** 募集設定（normalizeGlConfig の形）。班の数を変えた直後は、保存する前でも変えたものにする */
  config: null,
  applications: [],
  /** @type {Map<string, object>} */
  assignments: new Map(),
  loading: false,
  /** 全体で共通の学部の一覧 */
  sharedFaculties: []
});

const eventId = computed(() => selectionState.selectedEventId);
const eventName = computed(() => ensureString(selectedEvent.value?.name) || eventId.value);
/** 選んでいるイベントの日程（無ければ募集設定に残っている日程） */
const currentSchedules = computed(() => {
  const schedules = eventSchedules.value;
  if (schedules.length) return schedules.map((schedule) => ({ ...schedule }));
  const fallback = glData.config?.schedules;
  return Array.isArray(fallback) ? fallback.map((schedule) => ({ ...schedule })) : [];
});
const renderableSchedules = computed(() =>
  buildRenderableSchedules(currentSchedules.value, glData.config?.schedules || [], glData.applications)
);
const findAssignment = (glId, scheduleId) => getAssignmentForSchedule(glData.assignments, glId, scheduleId);

let host = null;

function setStatus(message, variant = "info") {
  glConfigState.status = { message: ensureString(message), variant };
}

function setApplicationsNotice(message = "", variant = "info") {
  glApplicationsState.notice = { message: ensureString(message), variant };
}

function resetApplicationFilters() {
  setApplicationsNotice();
  glApplicationsState.sourceFilter = "all";
  glApplicationsState.roleFilter = "all";
  glApplicationsState.bucketFilter = "all";
}

/** 読み込んだ設定を、募集設定のフォームに入れる（設定が無ければ空にする） */
function fillConfigForm(config) {
  glConfigState.form = config ? configFormFromConfig(config) : emptyConfigForm();
  glConfigState.defaultTeamCount = deriveTeamCountFromConfig(config?.defaultTeams || config?.teams || []);
}

/** 設定を少し変えたもの（保存する前の班の数を、応募一覧の班の選び方に映すため） */
function patchConfig(patch) {
  glData.config = { ...(glData.config || {}), ...patch };
}

// --- 募集設定（GlPanel.vue） ---

export function setActiveTab(tab) {
  glConfigState.tab = tab === "applications" ? "applications" : "config";
}

/** 上の「班の数」を変えたとき。保存する前でも、応募一覧の班の選び方に映す */
export function handleDefaultTeamCountChange() {
  const { count, error } = parseTeamCount(glConfigState.form.teamCount);
  if (error) {
    setStatus(error, "error");
    return;
  }
  const teams = buildSequentialTeams(count);
  patchConfig({ defaultTeams: teams, teams });
  glConfigState.defaultTeamCount = count;
}

/** 日程ごとの班の数を変えたとき。正しくない数なら、前の値に戻す */
export function handleScheduleTeamChange(scheduleId) {
  const id = ensureString(scheduleId);
  if (!id) return;
  const scheduleTeams = { ...(glData.config?.scheduleTeams || {}) };
  const raw = ensureString(glConfigState.form.scheduleTeams[id]);
  if (!raw) {
    delete scheduleTeams[id];
    glConfigState.form.scheduleTeams[id] = "";
    patchConfig({ scheduleTeams });
    return;
  }
  const { count, error } = parseTeamCount(raw);
  if (error) {
    setStatus(error, "error");
    const previous = overrideTeamCount(scheduleTeams[id]);
    glConfigState.form.scheduleTeams[id] = Number.isFinite(previous) ? String(previous) : "";
    return;
  }
  glConfigState.form.scheduleTeams[id] = String(count);
  scheduleTeams[id] = { teams: buildSequentialTeams(count), teamCount: count };
  patchConfig({ scheduleTeams });
}

/** 入力を確かめて、募集設定を保存する */
export async function saveConfig() {
  if (!eventId.value) {
    setStatus("イベントを選択してください。", "warning");
    return;
  }
  if (glConfigState.busy) return;
  const result = validateConfigForm(glConfigState.form, glConfigState.schedules.map((schedule) => schedule.id));
  if (result.error) {
    setStatus(result.error, "error");
    document.getElementById(result.focus)?.focus();
    return;
  }
  const teams = buildSequentialTeams(result.teamCount);
  // 欄に出ていない日程の設定は、そのまま残す
  const shown = new Set(glConfigState.schedules.map((schedule) => schedule.id));
  const overrides = Object.fromEntries(
    Object.entries(glData.config?.scheduleTeams || {}).filter(([scheduleId]) => !shown.has(scheduleId))
  );
  Object.entries(result.scheduleCounts).forEach(([scheduleId, count]) => {
    overrides[scheduleId] = { teams: buildSequentialTeams(count), teamCount: count };
  });
  const scheduleTeams = normalizeScheduleTeamConfig(overrides, teams);
  const faculties = normalizeFacultyList(glData.config?.faculties || []);
  glConfigState.busy = true;
  try {
    await saveGlConfig(eventId.value, {
      slug: eventId.value,
      startAt: result.startAt,
      endAt: result.endAt,
      faculties,
      teams,
      scheduleTeams,
      schedules: currentSchedules.value,
      current: glData.config
    });
    patchConfig({ faculties, defaultTeams: teams, teams, scheduleTeams });
    setStatus("募集設定を保存しました。", "success");
  } catch (error) {
    console.error("GL の募集設定を保存できませんでした", error);
    setStatus(error?.message || "募集設定の保存に失敗しました。", "error");
  } finally {
    glConfigState.busy = false;
  }
}

/** GL 応募フォームの URL をコピーする（フォームはイベントの ID で開く） */
export async function copyFormUrl() {
  try {
    if (!eventId.value) throw new Error("イベントを選択してください。");
    if (!(await copyText(buildGlFormUrl(window.location.href, eventId.value)))) {
      throw new Error("応募URLのコピーに失敗しました。");
    }
    setStatus("応募URLをコピーしました。", "success");
    glConfigState.copyAnnouncement = "GL応募フォームのURLをコピーしました。";
  } catch (error) {
    console.error("GL 応募フォームの URL をコピーできませんでした", error);
    setStatus(error?.message || "応募URLのコピーに失敗しました。", "error");
    glConfigState.copyAnnouncement = "GL応募フォームのURLをコピーできませんでした。";
  }
}

// --- 応募一覧（GlApplications.vue） ---

/** 見え方（日程別・応募者別）を切り替える */
export function setActiveApplicationView(view) {
  glApplicationsState.view = view === "applicant" ? "applicant" : "schedule";
}

/** 絞り込みを変える（key は sourceFilter・roleFilter・bucketFilter） */
export function setApplicationFilter(key, value) {
  if (["sourceFilter", "roleFilter", "bucketFilter"].includes(key)) {
    glApplicationsState[key] = ensureString(value) || "all";
  }
}

/** 班割当の選択を変えたとき */
export function handleAssignmentChange(glId, scheduleId, value) {
  if (!ensureString(glId) || !ensureString(scheduleId)) return;
  applyGlAssignment(eventId.value, { glId, scheduleId, value, user: authState.user }).catch((error) => {
    console.error("班割当を更新できませんでした", error);
    setStatus("班割当の更新に失敗しました。", "error");
  });
}

// --- 内部スタッフ（GlInternalStaffDialog.vue） ---

/** 内部スタッフのダイアログを開く。applicationId を渡すと、その人の編集 */
export function openInternalStaffDialog(applicationId = "") {
  if (!eventId.value) return;
  const id = ensureString(applicationId);
  const existing = id
    ? glData.applications.find((entry) => ensureString(entry.id) === id && entry.sourceType === "internal") || null
    : null;
  const faculties = glData.sharedFaculties.length ? glData.sharedFaculties : glData.config?.faculties || [];
  const shiftOptions = buildShiftOptions(currentSchedules.value);
  Object.assign(glInternalStaffState, {
    mode: existing ? "edit" : "create",
    editingId: existing ? ensureString(existing.id) : "",
    faculties,
    shiftOptions,
    form: existing ? internalStaffFormFromApplication(existing, { faculties, shiftOptions }) : emptyInternalStaffForm(shiftOptions),
    error: "",
    busy: false
  });
  openDialog(INTERNAL_STAFF_DIALOG_ID);
}

export function closeInternalStaffDialog() {
  closeDialog(INTERNAL_STAFF_DIALOG_ID);
}

/** 学部を選び直したとき */
export function changeInternalFaculty() {
  changeFaculty(glInternalStaffState.form, glInternalStaffState.faculties);
}

/** 学部以下の所属のある段を選んだとき */
export function selectInternalAcademic(depth, value) {
  const form = glInternalStaffState.form;
  form.academic = selectAcademicLevel(form.academic, depth, value);
  if (!form.academic.customVisible) form.academicCustom = "";
}

export async function submitInternalStaff() {
  if (!eventId.value || glInternalStaffState.busy) return;
  const result = validateInternalStaffForm(glInternalStaffState.form);
  if (result.error) {
    glInternalStaffState.error = result.error;
    document.getElementById(`gl-internal-${result.focus}`)?.focus();
    return;
  }
  const editingId = glInternalStaffState.editingId;
  glInternalStaffState.busy = true;
  glInternalStaffState.error = "";
  try {
    await saveInternalApplication(eventId.value, {
      data: result.data,
      existing: glData.applications.find((entry) => ensureString(entry.id) === ensureString(editingId)) || null,
      slug: ensureString(glData.config?.slug) || eventId.value
    });
    closeInternalStaffDialog();
    setApplicationsNotice(editingId ? "内部スタッフを更新しました。" : "内部スタッフを追加しました。", "success");
  } catch (error) {
    console.error("内部スタッフを保存できませんでした", error);
    glInternalStaffState.error = "内部スタッフの保存に失敗しました。";
  } finally {
    glInternalStaffState.busy = false;
  }
}

export async function deleteInternalStaff() {
  const id = glInternalStaffState.editingId;
  if (!eventId.value || !id || glInternalStaffState.busy || !host) return;
  const name = ensureString(glInternalStaffState.form.name) || "この内部スタッフ";
  // 確かめのダイアログを開くと、内部スタッフのダイアログは閉じる
  const confirmed = await host.confirm({
    title: "内部スタッフの削除",
    description: `「${name}」と、その班割当を削除します。よろしいですか？`,
    confirmLabel: "削除する",
    cancelLabel: "キャンセル",
    tone: "danger"
  });
  if (!confirmed) return;
  try {
    await deleteInternalApplication(eventId.value, id, glData.assignments.get(id) || null);
    setApplicationsNotice("内部スタッフを削除しました。", "success");
  } catch (error) {
    console.error("内部スタッフを削除できませんでした", error);
    setApplicationsNotice("内部スタッフの削除に失敗しました。", "error");
  }
}

// --- 印刷（print-manager.js から） ---

/** シフト表の印刷 */
export function buildShiftTablePrintPreview({ printSettings } = {}) {
  if (!eventId.value) return { message: "イベントを選択してください。" };
  const schedules = renderableSchedules.value.map((schedule) => ({
    id: ensureString(schedule.id),
    label: ensureString(schedule.label) || ensureString(schedule.date) || schedule.id || "日程",
    date: ensureString(schedule.date)
  }));
  const entries = glData.applications.filter(Boolean).map((application) => {
    const values = {};
    schedules.forEach((schedule) => {
      const value = resolveEffectiveAssignmentValue(application, findAssignment(application.id, schedule.id));
      values[schedule.id] =
        formatAssignmentLabelForPrint(value) || ensureString(resolveScheduleResponseValue(application, schedule.id).text) || "未回答";
    });
    return {
      id: ensureString(application.id),
      name: ensureString(application.name) || "(無記入)",
      phonetic: ensureString(application.phonetic),
      grade: ensureString(application.grade),
      gender: ensureString(application.gender),
      department: buildAcademicPathText(application),
      email: ensureString(application.email),
      sourceType: application.sourceType === "internal" ? "internal" : "external",
      values
    };
  });
  const compare = (a, b) => a.localeCompare(b, "ja", { numeric: true, sensitivity: "base" });
  entries.sort(
    (a, b) =>
      compare(a.name, b.name) || getGradeSortWeight(a.grade) - getGradeSortWeight(b.grade) || compare(a.department, b.department)
  );
  const sections = [
    { label: "運営スタッフ", entries: entries.filter((entry) => entry.sourceType === "internal") },
    { label: "協力スタッフ", entries: entries.filter((entry) => entry.sourceType !== "internal") }
  ].filter((section) => section.entries.length);
  if (!sections.length) return { message: "印刷できるシフト情報がありません。" };
  try {
    return buildGlShiftTablePrintHtml({
      eventName: eventName.value,
      schedules,
      sections,
      generatedAt: new Date(),
      printOptions: printSettings
    });
  } catch (error) {
    logPrintWarn("GL shift print generation failed", error);
    return { message: "シフト表の印刷データ生成に失敗しました。" };
  }
}

/** 選んでいる日程のスタッフ印刷（班に入っている人と運営待機の人） */
export function buildStaffPrintPreview({ printSettings, scheduleId } = {}) {
  if (!eventId.value) return { message: "イベントを選択してください。" };
  const targetId = ensureString(scheduleId);
  if (!targetId) return { message: "スタッフ印刷をするには、日程の管理で日程を選択してください。" };
  const schedule = currentSchedules.value.find((item) => ensureString(item?.id) === targetId) || null;
  const groups = buildStaffPrintGroups(
    glData.applications.filter(Boolean).map((application) => ({
      id: ensureString(application.id),
      assignment: findAssignment(ensureString(application.id), targetId),
      name: application.name,
      phonetic: application.phonetic,
      faculty: application.faculty,
      department: application.department,
      grade: application.grade,
      sourceType: application.sourceType
    }))
  );
  const totalCount = groups.reduce((sum, group) => sum + group.members.length, 0);
  if (!totalCount) return { message: "この日程に印刷できるスタッフがまだ登録されていません。" };
  try {
    return buildStaffPrintHtml({
      eventName: eventName.value,
      scheduleLabel: ensureString(schedule?.label) || targetId,
      scheduleLocation: ensureString(schedule?.location),
      scheduleRange: formatPrintDateTimeRange(schedule?.startAt, schedule?.endAt),
      groups,
      totalCount,
      generatedAt: new Date(),
      printOptions: printSettings
    });
  } catch (error) {
    logPrintWarn("Staff print generation failed", error);
    return { message: "スタッフ印刷のデータ生成に失敗しました。" };
  }
}

/** GlPanel.vue・GlApplications.vue・GlInternalStaffDialog.vue に渡す操作 */
export const glConfigActions = {
  setTab: setActiveTab,
  changeTeamCount: handleDefaultTeamCountChange,
  changeScheduleTeam: handleScheduleTeamChange,
  save: () => void saveConfig(),
  copyUrl: () => void copyFormUrl()
};
export const glApplicationsActions = {
  setView: setActiveApplicationView,
  setSourceFilter: (value) => setApplicationFilter("sourceFilter", value),
  setRoleFilter: (value) => setApplicationFilter("roleFilter", value),
  setBucketFilter: (value) => setApplicationFilter("bucketFilter", value),
  assign: handleAssignmentChange,
  addInternal: () => openInternalStaffDialog(),
  editInternal: (id) => openInternalStaffDialog(id)
};
export const glInternalStaffActions = {
  submit: () => void submitInternalStaff(),
  remove: () => void deleteInternalStaff(),
  close: closeInternalStaffDialog,
  changeFaculty: changeInternalFaculty,
  selectAcademic: selectInternalAcademic
};

/**
 * 見張りを始めます（EventAdminApp が1回だけ呼ぶ）。止める関数を返す。
 * @param {{ confirm: (options: object) => Promise<boolean> }} options
 */
export function initGlPanel(options) {
  host = options;
  const scope = effectScope(true);
  scope.run(() => {
    const isOpen = computed(() => activePanel.value === "gl");
    let stopData = [];
    let stopCatalog = null;
    const stopAll = () => {
      stopData.forEach((stop) => stop());
      stopData = [];
    };
    const clearData = () => {
      Object.assign(glData, { config: null, applications: [], assignments: new Map(), loading: false });
    };

    watch(
      [isOpen, eventId],
      ([open, id], [wasOpen, previousId] = [false, ""]) => {
        const changed = id !== previousId;
        if (changed) {
          resetApplicationFilters();
          setActiveTab("config");
        }
        if (!open) {
          // パネルを閉じている間は読み込まない
          stopAll();
          stopCatalog?.();
          stopCatalog = null;
          clearData();
          return;
        }
        if (!stopCatalog) {
          stopCatalog = onValue(glIntakeFacultyCatalogRef, (snapshot) => {
            glData.sharedFaculties = normalizeFacultyList(snapshot.val() || {});
          });
        }
        if (!changed && wasOpen) return;
        setStatus("");
        stopAll();
        clearData();
        fillConfigForm(null);
        if (!id) return;
        glData.loading = true;
        stopData = [
          watchGlConfig(id, (config) => {
            glData.config = config;
            fillConfigForm(config);
          }),
          watchGlApplications(id, (applications) => {
            glData.loading = false;
            glData.applications = applications;
          }),
          watchGlAssignments(id, (assignments) => {
            glData.assignments = assignments;
          })
        ];
      },
      { immediate: true }
    );

    // 募集設定の「日程ごとの班数」の欄と、イベントを選んでいるか
    watchEffect(() => {
      glConfigState.hasEvent = Boolean(eventId.value);
      glConfigState.schedules = renderableSchedules.value.map((schedule) => ({
        id: schedule.id,
        label: ensureString(schedule.label) || ensureString(schedule.date) || schedule.id || "日程",
        date: ensureString(schedule.date)
      }));
    });

    // 応募一覧の中身（開いているときだけ作る）
    watchEffect(() => {
      if (!isOpen.value) return;
      const hasEvent = Boolean(eventId.value);
      glApplicationsState.hasEvent = hasEvent;
      glApplicationsState.loading = hasEvent && glData.loading;
      if (!hasEvent || glData.loading) {
        glApplicationsState.board = { sections: [], visibleCount: 0 };
        glApplicationsState.matrix = { schedules: [], rows: [] };
        return;
      }
      const { board, matrix } = computeGlApplications({
        schedules: renderableSchedules.value,
        applications: glData.applications,
        getAssignment: findAssignment,
        config: glData.config,
        view: glApplicationsState.view,
        sourceFilter: glApplicationsState.sourceFilter,
        roleFilter: glApplicationsState.roleFilter,
        bucketFilter: glApplicationsState.bucketFilter
      });
      glApplicationsState.board = board;
      glApplicationsState.matrix = matrix;
    });

    onScopeDispose(() => {
      stopAll();
      stopCatalog?.();
    });
  });
  return () => {
    scope.stop();
    host = null;
  };
}
