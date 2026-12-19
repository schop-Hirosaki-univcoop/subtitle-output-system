import {
  onValue,
  update,
  push,
  glIntakeFacultyCatalogRef
} from "../../shared/firebase/client.js";
import { logError } from "../helpers.js";
import { ensureString } from "../../shared/text.js";
import { normalizeFacultyList } from "../tools/gl-faculty-utils.js";

import {
  buildGlShiftTablePrintHtml,
  buildStaffPrintHtml,
  formatPrintDateTimeRange,
  logPrintWarn
} from "../../shared/print-utils.js";
import { buildStaffPrintGroups } from "./gl-utils.js";
// ユーティリティ関数と定数を gl-utils.js からインポート（フェーズ2 段階1）
// 応募管理機能を gl-application-manager.js からインポート（フェーズ2 段階3）
// 割り当て管理機能を gl-assignment-manager.js からインポート（フェーズ2 段階4）
// 設定管理機能を gl-config-manager.js からインポート（フェーズ2 段階5）
import { GlApplicationManager } from "./gl-application-manager.js";
import { GlAssignmentManager } from "./gl-assignment-manager.js";
import { GlConfigManager } from "./gl-config-manager.js";
import { glApplicationsState, computeGlApplications } from "../../../src/events/gl-applications-state.js";
import {
  glInternalStaffState,
  buildShiftOptions,
  emptyInternalStaffForm,
  internalStaffFormFromApplication,
  changeFaculty,
  validateInternalStaffForm
} from "../../../src/events/gl-internal-staff-state.js";
import { selectAcademicLevel } from "../../../src/events/academic-path.js";
import {
  glConfigState,
  emptyConfigForm,
  configFormFromConfig,
  validateConfigForm,
  overrideTeamCount
} from "../../../src/events/gl-config-state.js";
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
  buildAcademicPathText
} from "./gl-utils.js";

// ユーティリティ関数は gl-utils.js に移行済み（フェーズ2 段階1）

export class GlToolManager {
  constructor(app) {
    this.app = app;
    this.dom = app.dom;
    this.currentEventId = "";
    this.currentEventName = "";
    this.currentSchedules = [];
    this.config = null;
    this.applications = [];
    this.assignments = new Map();
    this.loading = false;
    this.scheduleSyncPending = false;
    // configUnsubscribeはGlConfigManagerに移行（フェーズ2 段階5）
    // applicationsUnsubscribeはGlApplicationManagerに移行（フェーズ2 段階3）
    // assignmentsUnsubscribeはGlAssignmentManagerに移行（フェーズ2 段階4）
    this.sharedFaculties = [];
    // GL リストのパネルを開いているときだけ、読み込んで描く（setPanelActive）
    this.panelActive = false;
    this.sharedCatalogUnsubscribe = null;
    this.activeTab = "config";
    this.selectionUnsubscribe = this.app.addSelectionListener((detail) => this.handleSelection(detail));
    this.eventsUnsubscribe = this.app.addEventListener((events) => this.handleEvents(events));
    
    
    // GlApplicationManagerのインスタンスを作成（フェーズ2 段階3）
    this.applicationManager = new GlApplicationManager({
      onApplicationsLoaded: (applications) => {
        this.loading = false;
        this.applications = applications;
        this.renderApplications();
      },
      getCurrentEventId: () => this.currentEventId,
      getConfig: () => this.config,
      getDefaultSlug: () => this.getDefaultSlug()
    });
    
    // GlAssignmentManagerのインスタンスを作成（フェーズ2 段階4）
    this.assignmentManager = new GlAssignmentManager({
      onAssignmentsLoaded: (assignments) => {
        this.assignments = assignments;
        this.renderApplications();
      },
      getCurrentEventId: () => this.currentEventId,
      getCurrentUser: () => this.app?.currentUser || null
    });
    
    // GlConfigManagerのインスタンスを作成（フェーズ2 段階5）
    this.configManager = new GlConfigManager({
      onConfigLoaded: (config) => {
        this.config = config;
        this.fillConfigForm();
        this.refreshSchedules();
        this.renderApplications();
      },
      getCurrentEventId: () => this.currentEventId,
      getDefaultSlug: () => this.getDefaultSlug(),
      getAvailableSchedules: (options) => this.getAvailableSchedules(options)
    });
  }

  getAvailableSchedules({ includeConfigFallback = false } = {}) {
    const eventId = ensureString(this.currentEventId);
    if (!eventId) {
      if (includeConfigFallback && Array.isArray(this.config?.schedules)) {
        return this.config.schedules.map((schedule) => ({ ...schedule }));
      }
      return [];
    }

    const scheduleSource = [];
    const selectedEventId = ensureString(this.app?.selectedEventId);
    if (Array.isArray(this.app?.schedules) && selectedEventId === eventId) {
      scheduleSource.push(...this.app.schedules);
    }

    if (!scheduleSource.length && Array.isArray(this.app?.events)) {
      const match = this.app.events.find((entry) => ensureString(entry.id) === eventId);
      if (match && Array.isArray(match.schedules)) {
        scheduleSource.push(...match.schedules);
      }
    }

    if (
      !scheduleSource.length &&
      typeof this.app?.getParticipantEventsSnapshot === "function"
    ) {
      const snapshot = this.app.getParticipantEventsSnapshot();
      const match = Array.isArray(snapshot)
        ? snapshot.find((entry) => ensureString(entry?.id) === eventId)
        : null;
      if (match && Array.isArray(match.schedules)) {
        scheduleSource.push(...match.schedules);
      }
    }

    if (!scheduleSource.length && includeConfigFallback && Array.isArray(this.config?.schedules)) {
      return this.config.schedules.map((schedule) => ({ ...schedule }));
    }

    return scheduleSource.map((schedule) => ({ ...schedule }));
  }

  refreshSchedules() {
    this.currentSchedules = this.getAvailableSchedules({ includeConfigFallback: true });
    this.renderConfigSchedules();
  }

  // ---------------------------------------------------------------------------
  // 内部スタッフの追加・編集（GlInternalStaffDialog.vue）
  // ---------------------------------------------------------------------------

  /** ダイアログの要素を受け取ります（Vue がマウントしたとき）。 */
  registerInternalStaffDialog(element) {
    this.internalStaffDialog = element || null;
    if (element && typeof this.app.bindDialogDismiss === "function") {
      this.app.bindDialogDismiss(element);
    }
  }

  /**
   * 内部スタッフのダイアログを開きます。applicationId を渡すと、その人の編集になります。
   * @param {string} [applicationId]
   */
  openInternalStaffDialog(applicationId = "") {
    if (!this.currentEventId || !this.internalStaffDialog) {
      return;
    }
    const id = ensureString(applicationId);
    const existing = id
      ? this.applications.find((entry) => ensureString(entry.id) === id && entry.sourceType === "internal") || null
      : null;
    const faculties = this.getInternalFaculties();
    const shiftOptions = buildShiftOptions(this.currentSchedules);
    glInternalStaffState.mode = existing ? "edit" : "create";
    glInternalStaffState.editingId = existing ? ensureString(existing.id) : "";
    glInternalStaffState.faculties = faculties;
    glInternalStaffState.shiftOptions = shiftOptions;
    glInternalStaffState.form = existing
      ? internalStaffFormFromApplication(existing, { faculties, shiftOptions })
      : emptyInternalStaffForm(shiftOptions);
    glInternalStaffState.error = "";
    glInternalStaffState.busy = false;
    this.app.openDialog(this.internalStaffDialog);
  }

  closeInternalStaffDialog() {
    if (this.internalStaffDialog) {
      this.app.closeDialog(this.internalStaffDialog);
    }
  }

  /** 学部を選び直したとき。 */
  changeInternalFaculty() {
    changeFaculty(glInternalStaffState.form, glInternalStaffState.faculties);
  }

  /** 学部以下の所属のある段を選んだとき。 */
  selectInternalAcademic(depth, value) {
    const form = glInternalStaffState.form;
    form.academic = selectAcademicLevel(form.academic, depth, value);
    if (!form.academic.customVisible) {
      form.academicCustom = "";
    }
  }

  async submitInternalStaff() {
    if (!this.currentEventId || glInternalStaffState.busy) {
      return;
    }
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
      await this.applicationManager.saveInternalApplication(result.data, editingId, this.applications);
      this.closeInternalStaffDialog();
      this.setApplicationsNotice(editingId ? "内部スタッフを更新しました。" : "内部スタッフを追加しました。", "success");
    } catch (error) {
      logError("Failed to save internal staff", error);
      glInternalStaffState.error = "内部スタッフの保存に失敗しました。";
    } finally {
      glInternalStaffState.busy = false;
    }
  }

  async deleteInternalStaff() {
    const id = glInternalStaffState.editingId;
    if (!this.currentEventId || !id || glInternalStaffState.busy) {
      return;
    }
    const name = ensureString(glInternalStaffState.form.name) || "この内部スタッフ";
    // 確かめのダイアログを開くと、内部スタッフのダイアログは閉じる
    const confirmed = await this.app.confirm({
      title: "内部スタッフの削除",
      description: `「${name}」と、その班割当を削除します。よろしいですか？`,
      confirmLabel: "削除する",
      cancelLabel: "キャンセル",
      tone: "danger"
    });
    if (!confirmed) {
      return;
    }
    try {
      await this.applicationManager.deleteInternalApplication(id, this.assignments);
      this.setApplicationsNotice("内部スタッフを削除しました。", "success");
    } catch (error) {
      logError("Failed to delete internal staff", error);
      this.setApplicationsNotice("内部スタッフの削除に失敗しました。", "error");
    }
  }

  /** 応募一覧の見出しの下に知らせを出します（空なら消す）。 */
  setApplicationsNotice(message = "", variant = "info") {
    glApplicationsState.notice = { message: ensureString(message), variant };
  }

  getInternalFaculties() {
    const catalog = Array.isArray(this.sharedFaculties) ? this.sharedFaculties : [];
    const configFaculties = this.getConfigFaculties();
    return catalog.length ? catalog : configFaculties;
  }

  /** 応募一覧の見え方（日程別・応募者別・内部スタッフ）を切り替えます（GlApplications.vue から呼ぶ）。 */
  setActiveApplicationView(view) {
    glApplicationsState.view = view === "applicant" ? "applicant" : "schedule";
    this.renderApplications();
  }

  /** 応募一覧の絞り込みを変えます（key は sourceFilter・roleFilter・bucketFilter）。 */
  setApplicationFilter(key, value) {
    if (!["sourceFilter", "roleFilter", "bucketFilter"].includes(key)) return;
    glApplicationsState[key] = ensureString(value) || "all";
    this.renderApplications();
  }

  // ---------------------------------------------------------------------------
  // 表示モードのタブと募集設定（GlPanel.vue）
  // ---------------------------------------------------------------------------

  /** 表示モード（募集設定・応募一覧）を切り替えます。 */
  setActiveTab(tab) {
    glConfigState.tab = tab === "applications" ? "applications" : "config";
  }

  /** イベントを選んでいるかを、募集設定の表示に伝えます。 */
  syncConfigVisibility() {
    glConfigState.hasEvent = Boolean(this.currentEventId);
  }

  /** 読み込んだ設定を、募集設定のフォームに入れます（設定が無ければ空にする）。 */
  fillConfigForm() {
    glConfigState.form = this.config ? configFormFromConfig(this.config) : emptyConfigForm();
    glConfigState.defaultTeamCount = deriveTeamCountFromConfig(this.config?.defaultTeams || this.config?.teams || []);
  }

  /** 「日程ごとの班数」の欄に出す日程を作り直します。 */
  renderConfigSchedules() {
    glConfigState.schedules = buildRenderableSchedules(
      this.currentSchedules,
      this.config?.schedules || [],
      this.applications
    ).map((schedule) => ({
      id: schedule.id,
      label: ensureString(schedule.label) || ensureString(schedule.date) || schedule.id || "日程",
      date: ensureString(schedule.date)
    }));
  }

  /** 上の「班の数」を変えたとき。保存する前でも、応募一覧の班の選び方に映す。 */
  handleDefaultTeamCountChange() {
    const { count, error } = parseTeamCount(glConfigState.form.teamCount);
    if (error) {
      this.setStatus(error, "error");
      return;
    }
    if (!this.config || typeof this.config !== "object") {
      this.config = {};
    }
    const teams = buildSequentialTeams(count);
    this.config.defaultTeams = teams;
    this.config.teams = teams;
    glConfigState.defaultTeamCount = count;
    this.renderApplications();
  }

  /** 日程ごとの班の数を変えたとき。正しくない数なら、前の値に戻す。 */
  handleScheduleTeamChange(scheduleId) {
    const id = ensureString(scheduleId);
    if (!id) return;
    if (!this.config || typeof this.config !== "object") {
      this.config = {};
    }
    if (!this.config.scheduleTeams || typeof this.config.scheduleTeams !== "object") {
      this.config.scheduleTeams = {};
    }
    const raw = ensureString(glConfigState.form.scheduleTeams[id]);
    if (!raw) {
      delete this.config.scheduleTeams[id];
      glConfigState.form.scheduleTeams[id] = "";
      this.renderApplications();
      return;
    }
    const { count, error } = parseTeamCount(raw);
    if (error) {
      this.setStatus(error, "error");
      const previous = overrideTeamCount(this.config.scheduleTeams[id]);
      glConfigState.form.scheduleTeams[id] = Number.isFinite(previous) ? String(previous) : "";
      return;
    }
    glConfigState.form.scheduleTeams[id] = String(count);
    this.config.scheduleTeams[id] = { teams: buildSequentialTeams(count), teamCount: count };
    this.renderApplications();
  }

  /** 入力を確かめて、募集設定を保存します。 */
  async saveConfig() {
    if (!this.currentEventId) {
      this.setStatus("イベントを選択してください。", "warning");
      return;
    }
    if (glConfigState.busy) return;
    const result = validateConfigForm(
      glConfigState.form,
      glConfigState.schedules.map((schedule) => schedule.id)
    );
    if (result.error) {
      this.setStatus(result.error, "error");
      document.getElementById(result.focus)?.focus();
      return;
    }
    const teams = buildSequentialTeams(result.teamCount);
    // 欄に出ていない日程の設定は、そのまま残す
    const existing = this.config?.scheduleTeams && typeof this.config.scheduleTeams === "object"
      ? this.config.scheduleTeams
      : {};
    const overrides = {};
    const shown = new Set(glConfigState.schedules.map((schedule) => schedule.id));
    Object.entries(existing).forEach(([scheduleId, value]) => {
      if (!shown.has(scheduleId)) overrides[scheduleId] = value;
    });
    Object.entries(result.scheduleCounts).forEach(([scheduleId, count]) => {
      overrides[scheduleId] = { teams: buildSequentialTeams(count), teamCount: count };
    });
    const scheduleTeams = normalizeScheduleTeamConfig(overrides, teams);
    const faculties = normalizeFacultyList(this.config?.faculties || []);
    glConfigState.busy = true;
    try {
      await this.configManager.saveConfig(
        { startAt: result.startAt, endAt: result.endAt, faculties, teamCount: result.teamCount, scheduleTeams },
        this.config
      );
      if (!this.config || typeof this.config !== "object") {
        this.config = {};
      }
      Object.assign(this.config, { faculties, defaultTeams: teams, teams, scheduleTeams });
      this.setStatus("募集設定を保存しました。", "success");
    } catch (error) {
      logError("Failed to save GL config", error);
      this.setStatus(error?.message || "募集設定の保存に失敗しました。", "error");
    } finally {
      glConfigState.busy = false;
    }
  }

  /** GL 応募フォームの URL をコピーします。 */
  async copyFormUrl() {
    try {
      await this.configManager.copyFormUrl();
      this.setStatus("応募URLをコピーしました。", "success");
      glConfigState.copyAnnouncement = "GL応募フォームのURLをコピーしました。";
    } catch (error) {
      logError("Failed to copy GL form URL", error);
      this.setStatus(error?.message || "応募URLのコピーに失敗しました。", "error");
      glConfigState.copyAnnouncement = "GL応募フォームのURLをコピーできませんでした。";
    }
  }

  /** 募集設定の見出しの横に知らせを出します（空なら消す）。 */
  setStatus(message, variant = "info") {
    glConfigState.status = { message: ensureString(message), variant };
  }

  resetFlowState() {
    this.detachListeners();
    this.currentEventId = "";
    this.currentEventName = "";
    this.currentSchedules = [];
    this.config = null;
    this.applications = [];
    this.assignments = new Map();
    this.resetApplicationFilters();
    this.loading = false;
    this.syncConfigVisibility();
    this.setActiveTab("config");
    this.fillConfigForm();
    this.renderApplications();
    this.renderConfigSchedules();
  }

  resetContext(options = {}) {
    const reason = ensureString(options?.reason);
    const shouldPreserve = reason === "schedule-change" && !options?.clearDataset;
    if (shouldPreserve) {
      return;
    }
    this.applications = [];
    this.assignments = new Map();
    this.renderApplications();
    this.renderConfigSchedules();
  }

  handleEvents(events = []) {
    if (!Array.isArray(events)) {
      return;
    }
    const active = events.find((event) => ensureString(event.id) === this.currentEventId) || null;
    if (active) {
      this.currentEventName = ensureString(active.name) || this.currentEventId;
    }
    if (!this.panelActive) {
      return;
    }
    this.refreshSchedules();
    this.renderApplications();
  }

  handleSelection(detail = {}) {
    const hasEventId = Object.prototype.hasOwnProperty.call(detail, "eventId");
    const eventId = hasEventId ? ensureString(detail.eventId) : this.currentEventId;
    const eventName = ensureString(detail.eventName);
    const changed = eventId !== this.currentEventId;
    this.currentEventId = eventId;
    this.currentEventName = eventName || this.currentEventName || eventId;
    if (!this.panelActive) {
      // パネルを閉じている間は読み込まない。イベントが変わったら、前のイベントの購読だけやめる
      if (changed) {
        this.resetApplicationFilters();
        this.detachListeners();
      }
      return;
    }
    this.refreshSchedules();
    this.syncConfigVisibility();
    this.setStatus("", "info");
    if (changed) {
      this.resetApplicationFilters();
      this.setActiveTab("config");
      this.config = null;
      this.fillConfigForm();
      this.attachListeners();
    }
  }

  /**
   * GL リストのパネルを開いた・閉じたときに呼びます（navigation-manager.js）。
   * 開いている間だけ、選択中のイベントの設定・応募・割り当てと学部の一覧を購読して描く。
   */
  setPanelActive(active) {
    const next = Boolean(active);
    if (next === this.panelActive) {
      return;
    }
    this.panelActive = next;
    if (!next) {
      this.detachListeners();
      this.stopSharedCatalog();
      this.config = null;
      this.applications = [];
      this.assignments = new Map();
      return;
    }
    this.startSharedCatalog();
    this.refreshSchedules();
    this.syncConfigVisibility();
    this.attachListeners();
  }

  startSharedCatalog() {
    if (this.sharedCatalogUnsubscribe) return;
    this.sharedCatalogUnsubscribe = onValue(glIntakeFacultyCatalogRef, (snapshot) => {
      this.applySharedCatalog(snapshot.val() || {});
    });
  }

  stopSharedCatalog() {
    if (typeof this.sharedCatalogUnsubscribe === "function") {
      this.sharedCatalogUnsubscribe();
    }
    this.sharedCatalogUnsubscribe = null;
  }

  detachListeners() {
    // GlConfigManagerに委譲（フェーズ2 段階5）
    this.configManager.unsubscribeConfig();
    // GlApplicationManagerに委譲（フェーズ2 段階3）
    this.applicationManager.unsubscribeApplications();
    // GlAssignmentManagerに委譲（フェーズ2 段階4）
    this.assignmentManager.unsubscribeAssignments();
  }

  attachListeners() {
    this.detachListeners();
    if (!this.currentEventId) {
      this.config = null;
      this.applications = [];
      this.assignments = new Map();
      this.renderApplications();
      return;
    }
    this.loading = true;
    this.renderApplications();
    // GlConfigManagerに委譲（フェーズ2 段階5）
    this.configManager.subscribeConfig(this.currentEventId);
    // GlApplicationManagerに委譲（フェーズ2 段階3）
    this.loading = true;
    this.applicationManager.subscribeApplications(this.currentEventId);
    // GlAssignmentManagerに委譲（フェーズ2 段階4）
    this.assignmentManager.subscribeAssignments(this.currentEventId);
  }

  applySharedCatalog(raw) {
    // GlConfigManagerに委譲（フェーズ2 段階5）
    const catalog = this.configManager.applySharedCatalog(raw);
    this.sharedFaculties = catalog.faculties;
  }

  getConfigFaculties() {
    return Array.isArray(this.config?.faculties) ? this.config.faculties : [];
  }

  getDefaultSlug() {
    return ensureString(this.currentEventId);
  }

  resetApplicationFilters() {
    glApplicationsState.notice = { message: "", variant: "info" };
    glApplicationsState.sourceFilter = "all";
    glApplicationsState.roleFilter = "all";
    glApplicationsState.bucketFilter = "all";
  }

  /**
   * 応募一覧（GlApplications.vue）の中身を作り直します。設定・応募・割り当ての読み込みが続けて届くので、
   * 同じ処理の中で何度呼ばれても、作り直すのは最後に1回だけにする。
   */
  renderApplications() {
    if (!this.panelActive || this.applicationsRenderQueued) return;
    this.applicationsRenderQueued = true;
    queueMicrotask(() => {
      this.applicationsRenderQueued = false;
      this.flushApplications();
    });
  }

  /** 表示している見え方の分だけ、応募一覧の中身を作ります。 */
  flushApplications() {
    const hasEvent = Boolean(this.currentEventId);
    glApplicationsState.hasEvent = hasEvent;
    glApplicationsState.loading = hasEvent && this.loading;
    if (!hasEvent || this.loading) {
      glApplicationsState.board = { sections: [], visibleCount: 0 };
      glApplicationsState.matrix = { schedules: [], rows: [] };
      return;
    }
    const schedules = buildRenderableSchedules(
      this.currentSchedules,
      this.config?.schedules || [],
      this.applications
    );
    const { board, matrix } = computeGlApplications({
      schedules,
      applications: this.applications,
      getAssignment: (glId, scheduleId) => this.getAssignmentForSchedule(glId, scheduleId),
      config: this.config,
      view: glApplicationsState.view,
      sourceFilter: glApplicationsState.sourceFilter,
      roleFilter: glApplicationsState.roleFilter,
      bucketFilter: glApplicationsState.bucketFilter
    });
    glApplicationsState.board = board;
    glApplicationsState.matrix = matrix;
  }

  buildShiftTablePrintPreview({ printSettings } = {}) {
    if (!this.currentEventId) {
      return { message: "イベントを選択してください。" };
    }

    const schedules = buildRenderableSchedules(
      this.currentSchedules,
      this.config?.schedules || [],
      this.applications
    );
    const printableSchedules = schedules.map((schedule) => ({
      id: ensureString(schedule.id),
      label: ensureString(schedule.label) || ensureString(schedule.date) || schedule.id || "日程",
      date: ensureString(schedule.date)
    }));

    const applications = Array.isArray(this.applications) ? this.applications.filter(Boolean) : [];
    if (!applications.length) {
      return { message: "印刷できるシフト情報がありません。" };
    }

    const entries = applications.map((application) => {
      const values = {};
      printableSchedules.forEach((schedule) => {
        const assignment = this.getAssignmentForSchedule(application.id, schedule.id);
        const assignmentValue = resolveEffectiveAssignmentValue(application, assignment);
        const assignmentLabel = formatAssignmentLabelForPrint(assignmentValue);
        const responseDescriptor = resolveScheduleResponseValue(application, schedule.id);
        const responseText = ensureString(responseDescriptor.text);
        const displayValue = assignmentLabel || responseText || "未回答";
        values[schedule.id] = displayValue;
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

    entries.sort((a, b) => {
      const nameCompare = a.name.localeCompare(b.name, "ja", { numeric: true, sensitivity: "base" });
      if (nameCompare !== 0) {
        return nameCompare;
      }
      const gradeCompare = getGradeSortWeight(a.grade) - getGradeSortWeight(b.grade);
      if (gradeCompare !== 0) {
        return gradeCompare;
      }
      const departmentA = ensureString(a.department);
      const departmentB = ensureString(b.department);
      return departmentA.localeCompare(departmentB, "ja", { numeric: true, sensitivity: "base" });
    });

    const internalEntries = entries.filter((entry) => entry.sourceType === "internal");
    const externalEntries = entries.filter((entry) => entry.sourceType !== "internal");
    const sections = [];
    if (internalEntries.length) {
      sections.push({ label: "運営スタッフ", entries: internalEntries });
    }
    if (externalEntries.length) {
      sections.push({ label: "協力スタッフ", entries: externalEntries });
    }

    if (!sections.length) {
      return { message: "印刷できるシフト情報がありません。" };
    }

    try {
      return buildGlShiftTablePrintHtml({
        eventName: this.currentEventName,
        schedules: printableSchedules,
        sections,
        generatedAt: new Date(),
        printOptions: printSettings
      });
    } catch (error) {
      logPrintWarn("GL shift print generation failed", error);
      return { message: "シフト表の印刷データ生成に失敗しました。" };
    }
  }

  /**
   * 選択中の日程のスタッフ印刷（班に入っている人と運営待機の人）を作ります。
   * @param {{ printSettings?: object, scheduleId?: string }} options
   */
  buildStaffPrintPreview({ printSettings, scheduleId } = {}) {
    if (!this.currentEventId) {
      return { message: "イベントを選択してください。" };
    }
    const targetScheduleId = ensureString(scheduleId);
    if (!targetScheduleId) {
      return { message: "スタッフ印刷をするには、日程の管理で日程を選択してください。" };
    }
    const schedule =
      (Array.isArray(this.currentSchedules) ? this.currentSchedules : []).find(
        (item) => ensureString(item?.id) === targetScheduleId
      ) || null;
    const applications = Array.isArray(this.applications) ? this.applications.filter(Boolean) : [];
    const groups = buildStaffPrintGroups(
      applications.map((application) => ({
        id: ensureString(application.id),
        assignment: this.getAssignmentForSchedule(ensureString(application.id), targetScheduleId),
        name: application.name,
        phonetic: application.phonetic,
        faculty: application.faculty,
        department: application.department,
        grade: application.grade,
        sourceType: application.sourceType
      }))
    );
    const totalCount = groups.reduce((sum, group) => sum + group.members.length, 0);
    if (!totalCount) {
      return { message: "この日程に印刷できるスタッフがまだ登録されていません。" };
    }
    try {
      return buildStaffPrintHtml({
        eventName: this.currentEventName,
        scheduleLabel: ensureString(schedule?.label) || targetScheduleId,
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

  getAssignmentForSchedule(glId, scheduleId) {
    // GlAssignmentManagerに委譲（フェーズ2 段階4）
    return this.assignmentManager.getAssignmentForSchedule(this.assignments, glId, scheduleId);
  }

  /** 班割当の選択を変えたとき（GlApplications.vue から呼ぶ）。 */
  handleAssignmentChange(glId, scheduleId, value) {
    if (!ensureString(glId) || !ensureString(scheduleId)) return;
    this.applyAssignment(glId, scheduleId, value).catch((error) => {
      logError("Failed to update GL assignment", error);
      this.setStatus("班割当の更新に失敗しました。", "error");
    });
  }

  async applyAssignment(glId, scheduleId, value) {
    // GlAssignmentManagerに委譲（フェーズ2 段階4）
    await this.assignmentManager.applyAssignment(glId, scheduleId, value);
  }
}
