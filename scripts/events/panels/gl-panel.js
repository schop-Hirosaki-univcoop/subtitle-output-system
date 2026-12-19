import {
  onValue,
  update,
  push,
  glIntakeFacultyCatalogRef
} from "../../operator/firebase.js";
import { ensureString, logError } from "../helpers.js";
import { normalizeFacultyList } from "../tools/gl-faculty-utils.js";

import {
  buildGlShiftTablePrintHtml,
  buildStaffPrintHtml,
  formatPrintDateTimeRange,
  logPrintWarn
} from "../../shared/print-utils.js";
import { buildStaffPrintGroups } from "./gl-utils.js";
// ユーティリティ関数と定数を gl-utils.js からインポート（フェーズ2 段階1）
// UI描画機能を gl-renderer.js からインポート（フェーズ2 段階2）
// 応募管理機能を gl-application-manager.js からインポート（フェーズ2 段階3）
// 割り当て管理機能を gl-assignment-manager.js からインポート（フェーズ2 段階4）
// 設定管理機能を gl-config-manager.js からインポート（フェーズ2 段階5）
import { GlRenderer } from "./gl-renderer.js";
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
  MAX_TEAM_COUNT,
  toDateTimeLocalString,
  toTimestamp,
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
    this.sharedSignature = "";
    this.sharedMeta = { updatedAt: 0, updatedByUid: "", updatedByName: "" };
    // GL リストのパネルを開いているときだけ、読み込んで描く（setPanelActive）
    this.panelActive = false;
    this.sharedCatalogUnsubscribe = null;
    this.activeTab = "config";
    this.selectionUnsubscribe = this.app.addSelectionListener((detail) => this.handleSelection(detail));
    this.eventsUnsubscribe = this.app.addEventListener((events) => this.handleEvents(events));
    
    // GlRendererのインスタンスを作成（フェーズ2 段階2）
    this.renderer = new GlRenderer({
      dom: this.dom,
      getState: () => ({
        currentEventId: this.currentEventId,
        currentEventName: this.currentEventName,
        currentSchedules: this.currentSchedules,
        config: this.config,
        applications: this.applications,
        assignments: this.assignments,
        loading: this.loading
      }),
      updateScheduleTeamNote: (element, scheduleId) => this.updateScheduleTeamNote(element, scheduleId)
    });
    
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
        if (this.dom.glPeriodStartInput && config) {
          this.dom.glPeriodStartInput.value = toDateTimeLocalString(config.startAt);
        }
        if (this.dom.glPeriodEndInput && config) {
          this.dom.glPeriodEndInput.value = toDateTimeLocalString(config.endAt);
        }
        if (this.dom.glTeamCountInput && config) {
          const teamCount = deriveTeamCountFromConfig(config.defaultTeams);
          this.dom.glTeamCountInput.value = teamCount > 0 ? String(teamCount) : "";
        }
        this.updateSlugPreview();
        this.refreshSchedules();
        this.renderApplications();
      },
      getCurrentEventId: () => this.currentEventId,
      getDefaultSlug: () => this.getDefaultSlug(),
      getAvailableSchedules: (options) => this.getAvailableSchedules(options),
      collectScheduleTeamSettings: (teams) => this.collectScheduleTeamSettings(teams),
      setStatus: (message, variant) => this.setStatus(message, variant),
      getConfig: () => this.config
    });
    
    this.bindDom();
    this.updateConfigVisibility();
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
    // syncScheduleSummaryCache()は削除 - 設定保存時(saveConfig())にのみ処理されるため不要
    this.renderScheduleTeamControls();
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

  bindDom() {
    if (this.dom.glConfigSaveButton) {
      this.dom.glConfigSaveButton.addEventListener("click", () => {
        this.saveConfig().catch((error) => {
          logError("Failed to save GL config", error);
          this.setStatus("募集設定の保存に失敗しました。", "error");
        });
      });
    }
    if (this.dom.glConfigCopyButton) {
      this.dom.glConfigCopyButton.addEventListener("click", () => {
        this.copyFormUrl().catch((error) => {
          logError("Failed to copy GL form URL", error);
          this.setStatus("応募URLのコピーに失敗しました。", "error");
        });
      });
    }
    if (this.dom.glTeamCountInput) {
      this.dom.glTeamCountInput.addEventListener("change", () => {
        this.handleDefaultTeamCountChange();
      });
    }
    if (this.dom.glScheduleTeamsList) {
      this.dom.glScheduleTeamsList.addEventListener("change", (event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || !target.matches("[data-schedule-team-input]")) {
          return;
        }
        this.handleScheduleTeamInput(target);
      });
    }
    const tabOrder = ["config", "applications"];
    const getTabButton = (tab) =>
      tab === "applications" ? this.dom.glTabApplicationsButton : this.dom.glTabConfigButton;
    tabOrder.forEach((tab) => {
      const button = getTabButton(tab);
      if (!button) {
        return;
      }
      button.addEventListener("click", () => {
        this.setActiveTab(tab);
        button.focus();
      });
      button.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
          return;
        }
        event.preventDefault();
        const direction = event.key === "ArrowRight" ? 1 : -1;
        let index = tabOrder.indexOf(tab);
        for (let step = 0; step < tabOrder.length; step += 1) {
          index = (index + direction + tabOrder.length) % tabOrder.length;
          const targetTab = tabOrder[index];
          const targetButton = getTabButton(targetTab);
          if (targetButton && !targetButton.disabled) {
            targetButton.focus();
            this.setActiveTab(targetTab);
            break;
          }
        }
      });
    });
    this.setActiveTab(this.activeTab);
  }

  setActiveTab(tab) {
    const normalized = tab === "applications" ? "applications" : "config";
    this.activeTab = normalized;
    const entries = [
      { tab: "config", button: this.dom.glTabConfigButton, panel: this.dom.glTabpanelConfig },
      { tab: "applications", button: this.dom.glTabApplicationsButton, panel: this.dom.glTabpanelApplications }
    ];
    entries.forEach(({ tab: key, button, panel }) => {
      const isActive = key === normalized;
      if (button) {
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-selected", isActive ? "true" : "false");
        button.setAttribute("tabindex", isActive ? "0" : "-1");
      }
      if (panel) {
        panel.hidden = !isActive;
        panel.setAttribute("aria-hidden", isActive ? "false" : "true");
      }
    });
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

  getDefaultTeamCountPreview() {
    const rawValue = ensureString(this.dom.glTeamCountInput?.value).trim();
    if (!rawValue) {
      return deriveTeamCountFromConfig(this.config?.defaultTeams || this.config?.teams || []);
    }
    const { count, error } = parseTeamCount(rawValue);
    if (error) {
      return deriveTeamCountFromConfig(this.config?.defaultTeams || this.config?.teams || []);
    }
    return count;
  }

  handleDefaultTeamCountChange() {
    if (!this.dom.glTeamCountInput) {
      return;
    }
    const rawValue = ensureString(this.dom.glTeamCountInput.value).trim();
    if (!this.config || typeof this.config !== "object") {
      this.config = {};
    }
    if (!rawValue) {
      this.config.defaultTeams = [];
      this.config.teams = [];
      this.renderScheduleTeamControls();
      this.renderApplications();
      return;
    }
    const { count, error } = parseTeamCount(rawValue);
    if (error) {
      this.setStatus(error, "error");
      return;
    }
    const teams = buildSequentialTeams(count);
    this.config.defaultTeams = teams;
    this.config.teams = teams;
    this.renderScheduleTeamControls();
    this.renderApplications();
  }

  setScheduleTeamOverride(scheduleId, count) {
    if (!this.config || typeof this.config !== "object") {
      this.config = {};
    }
    if (!this.config.scheduleTeams || typeof this.config.scheduleTeams !== "object") {
      this.config.scheduleTeams = {};
    }
    this.config.scheduleTeams[scheduleId] = {
      teams: buildSequentialTeams(count),
      teamCount: count
    };
  }

  handleScheduleTeamInput(input) {
    const wrapper = input.closest("[data-schedule-id]");
    const scheduleId = ensureString(wrapper?.dataset.scheduleId);
    if (!scheduleId) {
      return;
    }
    const rawValue = ensureString(input.value).trim();
    if (!rawValue) {
      if (this.config && this.config.scheduleTeams && typeof this.config.scheduleTeams === "object") {
        delete this.config.scheduleTeams[scheduleId];
      }
      input.value = "";
      input.dataset.previousValue = "";
      this.updateScheduleTeamNote(wrapper, scheduleId);
      this.renderApplications();
      return;
    }
    const { count, error } = parseTeamCount(rawValue);
    if (error) {
      input.setCustomValidity(error);
      input.reportValidity();
      this.setStatus(error, "error");
      const previous = ensureString(input.dataset.previousValue);
      if (previous) {
        input.value = previous;
      } else {
        input.value = "";
      }
      return;
    }
    input.setCustomValidity("");
    input.value = String(count);
    input.dataset.previousValue = String(count);
    this.setScheduleTeamOverride(scheduleId, count);
    this.updateScheduleTeamNote(wrapper, scheduleId);
    this.renderApplications();
  }

  updateScheduleTeamNote(element, scheduleId) {
    if (!element) {
      return;
    }
    const defaultCount = this.getDefaultTeamCountPreview();
    const note = element.querySelector('[data-role="schedule-note"]');
    const input = element.querySelector('[data-schedule-team-input]');
    if (input instanceof HTMLInputElement) {
      input.placeholder = defaultCount > 0 ? `${defaultCount}` : "";
    }
    const scheduleTeams = this.config?.scheduleTeams && typeof this.config.scheduleTeams === "object"
      ? this.config.scheduleTeams
      : {};
    const hasOverride = Object.prototype.hasOwnProperty.call(scheduleTeams, scheduleId);
    const entry = hasOverride ? scheduleTeams[scheduleId] : null;
    let overrideCount = null;
    if (entry) {
      if (Number.isFinite(entry?.teamCount)) {
        overrideCount = Math.max(0, Math.min(MAX_TEAM_COUNT, Math.floor(Number(entry.teamCount))));
      } else if (Array.isArray(entry?.teams)) {
        overrideCount = deriveTeamCountFromConfig(entry.teams);
      }
    }
    let message = "";
    if (Number.isFinite(overrideCount)) {
      if (overrideCount > 0) {
        message = `${overrideCount}班を自動生成します。`;
      } else {
        message = "この日程では班を作成しません。";
      }
    } else if (defaultCount > 0) {
      message = `未入力の場合は${defaultCount}班で自動生成されます。`;
    } else {
      message = "未入力の場合は班を作成しません。";
    }
    if (note) {
      note.textContent = message;
    }
  }

  createScheduleTeamRowElement() {
    // GlRendererに委譲（フェーズ2 段階2）
    return this.renderer.createScheduleTeamRowElement();
  }

  renderScheduleTeamControls() {
    // GlRendererに委譲（フェーズ2 段階2）
    this.renderer.renderScheduleTeamControls(
      this.currentSchedules,
      this.applications,
      this.config
    );
  }

  collectScheduleTeamSettings(defaultTeams = []) {
    const container = this.dom.glScheduleTeamsList;
    if (!container) {
      return {};
    }
    const inputs = Array.from(container.querySelectorAll("[data-schedule-team-input]"));
    const overrides = {};
    const seen = new Set();
    let firstInvalid = null;
    inputs.forEach((element) => {
      if (!(element instanceof HTMLInputElement)) {
        return;
      }
      const wrapper = element.closest("[data-schedule-id]");
      const scheduleId = ensureString(wrapper?.dataset.scheduleId);
      if (!scheduleId) {
        return;
      }
      seen.add(scheduleId);
      const rawValue = ensureString(element.value).trim();
      if (!rawValue) {
        element.setCustomValidity("");
        return;
      }
      const { count, error } = parseTeamCount(rawValue);
      if (error) {
        element.setCustomValidity(error);
        element.reportValidity();
        if (!firstInvalid) {
          firstInvalid = element;
        }
        return;
      }
      element.setCustomValidity("");
      overrides[scheduleId] = {
        teams: buildSequentialTeams(count),
        teamCount: count
      };
    });
    if (firstInvalid) {
      this.setStatus(firstInvalid.validationMessage || "班の数を確認してください。", "error");
      firstInvalid.focus();
      return null;
    }
    const existing = this.config?.scheduleTeams && typeof this.config.scheduleTeams === "object"
      ? this.config.scheduleTeams
      : {};
    Object.entries(existing).forEach(([scheduleId, value]) => {
      if (seen.has(scheduleId)) {
        return;
      }
      overrides[scheduleId] = value;
    });
    return normalizeScheduleTeamConfig(overrides, defaultTeams);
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
    this.updateConfigVisibility();
    this.setActiveTab("config");
    this.renderApplications();
    this.renderScheduleTeamControls();
    if (this.dom.glTeamCountInput) {
      this.dom.glTeamCountInput.value = "";
    }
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
    this.renderScheduleTeamControls();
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
    this.updateSlugPreview();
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
    this.updateConfigVisibility();
    this.updateSlugPreview();
    this.setStatus("", "info");
    if (changed) {
      this.resetApplicationFilters();
      this.setActiveTab("config");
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
    this.updateConfigVisibility();
    this.updateSlugPreview();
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

  applyConfig(raw) {
    // GlConfigManagerに委譲（フェーズ2 段階5）
    const config = this.configManager.normalizeConfig(raw);
    this.config = config;
    if (this.dom.glPeriodStartInput && config) {
      this.dom.glPeriodStartInput.value = toDateTimeLocalString(config.startAt);
    }
    if (this.dom.glPeriodEndInput && config) {
      this.dom.glPeriodEndInput.value = toDateTimeLocalString(config.endAt);
    }
    if (this.dom.glTeamCountInput && config) {
      const teamCount = deriveTeamCountFromConfig(config.defaultTeams);
      this.dom.glTeamCountInput.value = teamCount > 0 ? String(teamCount) : "";
    }
    this.updateSlugPreview();
    this.refreshSchedules();
    this.renderApplications();
  }

  applySharedCatalog(raw) {
    // GlConfigManagerに委譲（フェーズ2 段階5）
    const catalog = this.configManager.applySharedCatalog(raw);
    this.sharedFaculties = catalog.faculties;
    this.sharedSignature = catalog.signature;
    this.sharedMeta = catalog.meta;
    this.updateConfigVisibility();
  }

  getConfigFaculties() {
    return Array.isArray(this.config?.faculties) ? this.config.faculties : [];
  }

  useSharedFaculties() {
    if (!this.currentEventId) {
      this.setStatus("イベントを選択してください。", "warning");
      return;
    }
    if (!this.sharedFaculties.length) {
      this.setStatus("共通設定が読み込まれていません。", "warning");
      return;
    }
    const faculties = normalizeFacultyList(this.sharedFaculties);
    if (!this.config || typeof this.config !== "object") {
      this.config = {};
    }
    this.config.faculties = faculties;
    this.setStatus("共通設定を反映しました。必要に応じて保存してください。", "success");
  }

  // syncScheduleSummaryCache()を削除 - この処理は設定保存時(saveConfig())にのみ必要
  // イベント選択時の自動実行は権限エラーを引き起こすため削除

  updateConfigVisibility() {
    if (!this.dom.glConfigEventNote || !this.dom.glConfigContent) {
      return;
    }
    const hasEvent = Boolean(this.currentEventId);
    this.dom.glConfigEventNote.hidden = hasEvent;
    this.dom.glConfigContent.hidden = !hasEvent;
    if (this.dom.glConfigCopyButton) {
      this.dom.glConfigCopyButton.disabled = !hasEvent;
    }
    if (this.dom.glConfigSaveButton) {
      this.dom.glConfigSaveButton.disabled = !hasEvent;
    }
  }

  getDefaultSlug() {
    return ensureString(this.currentEventId);
  }

  updateSlugPreview() {
    const slug = this.getDefaultSlug();
    if (this.dom.glConfigCopyButton) {
      this.dom.glConfigCopyButton.disabled = !slug || !this.currentEventId;
    }
  }

  async saveConfig() {
    if (!this.currentEventId) {
      this.setStatus("イベントを選択してください。", "warning");
      return;
    }
    const startAt = toTimestamp(this.dom.glPeriodStartInput?.value || "");
    const endAt = toTimestamp(this.dom.glPeriodEndInput?.value || "");
    if (startAt !== null && endAt !== null && startAt > endAt) {
      this.setStatus("募集の終了日時は、開始日時より後にしてください。", "error");
      return;
    }
    const faculties = normalizeFacultyList(this.config?.faculties || []);
    const { count: teamCount, error: teamError } = parseTeamCount(this.dom.glTeamCountInput?.value);
    if (teamError) {
      this.setStatus(teamError, "error");
      if (this.dom.glTeamCountInput) {
        this.dom.glTeamCountInput.focus();
      }
      return;
    }
    // GlConfigManagerに委譲（フェーズ2 段階5）
    try {
      await this.configManager.saveConfig(
        { startAt, endAt, faculties, teamCount },
        this.config
      );
      // 設定を更新
    if (!this.config || typeof this.config !== "object") {
      this.config = {};
    }
      const teams = buildSequentialTeams(teamCount);
    this.config.faculties = faculties;
    this.config.defaultTeams = teams;
    this.config.teams = teams;
    const scheduleTeams = this.collectScheduleTeamSettings(teams);
    if (scheduleTeams === null) {
      return;
    }
    this.config.scheduleTeams = scheduleTeams;
      this.setStatus("募集設定を保存しました。", "success");
    } catch (error) {
      this.setStatus(error.message || "募集設定の保存に失敗しました。", "error");
      if (error.message.includes("班数") && this.dom.glTeamCountInput) {
        this.dom.glTeamCountInput.focus();
      }
    }
  }

  async copyFormUrl() {
    // GlConfigManagerに委譲（フェーズ2 段階5）
    try {
      const url = await this.configManager.copyFormUrl();
      this.setStatus("応募URLをコピーしました。", "success");
      if (this.dom.glConfigCopyStatus) {
        this.dom.glConfigCopyStatus.textContent = "GL応募フォームのURLをコピーしました。";
      }
      } catch (error) {
      this.setStatus(error.message || "応募URLのコピーに失敗しました。", "error");
    if (this.dom.glConfigCopyStatus) {
        this.dom.glConfigCopyStatus.textContent = "GL応募フォームのURLをコピーできませんでした。";
      }
    }
  }

  setStatus(message, variant = "info") {
    if (!this.dom.glConfigStatus) return;
    const text = ensureString(message);
    this.dom.glConfigStatus.textContent = text;
    this.dom.glConfigStatus.dataset.variant = variant;
    this.dom.glConfigStatus.hidden = !text;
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
