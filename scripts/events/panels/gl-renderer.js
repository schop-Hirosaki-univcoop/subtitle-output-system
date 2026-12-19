// gl-renderer.js: GLツール用のUI描画機能
// gl-panel.js から分離（フェーズ2 段階2）

import { ensureString } from "../helpers.js";
import { MAX_TEAM_COUNT, buildRenderableSchedules, deriveTeamCountFromConfig } from "./gl-utils.js";

/**
 * GlRenderer: GLツールのUI描画を担当するクラス
 * GlToolManagerからUI描画機能を分離（フェーズ2 段階2）
 */
export class GlRenderer {
  constructor(context) {
    // DOM要素への参照
    this.dom = context.dom;
    
    // 状態への参照（読み取り専用として使用）
    this.getState = context.getState || (() => ({}));
    
    // コールバック関数
    this.updateScheduleTeamNote = context.updateScheduleTeamNote || (() => {});
  }

  // ============================================
  // スケジュール班関連の描画メソッド
  // ============================================

  /**
   * スケジュール班の行要素を作成
   * @returns {HTMLElement} スケジュール班の行要素
   */
  createScheduleTeamRowElement() {
    const template = this.dom.glScheduleTeamTemplate;
    if (template?.content?.firstElementChild) {
      return template.content.firstElementChild.cloneNode(true);
    }
    const wrapper = document.createElement("div");
    wrapper.className = "gl-schedule-team";
    const header = document.createElement("div");
    header.className = "gl-schedule-team__header";
    const title = document.createElement("div");
    title.className = "gl-schedule-team__title";
    const label = document.createElement("span");
    label.className = "gl-schedule-team__label";
    label.dataset.role = "schedule-label";
    const date = document.createElement("span");
    date.className = "gl-schedule-team__date";
    date.dataset.role = "schedule-date";
    title.append(label, date);
    const field = document.createElement("label");
    field.className = "gl-schedule-team__field";
    const fieldLabel = document.createElement("span");
    fieldLabel.className = "gl-schedule-team__field-label";
    fieldLabel.textContent = "班の数";
    const input = document.createElement("input");
    input.className = "input input--dense gl-schedule-team__input";
    input.type = "number";
    input.min = "0";
    input.max = String(MAX_TEAM_COUNT);
    input.step = "1";
    input.inputMode = "numeric";
    input.dataset.scheduleTeamInput = "true";
    field.append(fieldLabel, input);
    header.append(title, field);
    const note = document.createElement("p");
    note.className = "gl-schedule-team__note";
    note.dataset.role = "schedule-note";
    wrapper.append(header, note);
    return wrapper;
  }

  /**
   * スケジュール班コントロールを描画
   * @param {Array} schedules - スケジュール配列
   * @param {Array} applications - 応募者配列
   * @param {Object} config - 設定オブジェクト
   */
  renderScheduleTeamControls(schedules = [], applications = [], config = null) {
    const container = this.dom.glScheduleTeamsList;
    const empty = this.dom.glScheduleTeamsEmpty;
    if (!container) {
      return;
    }
    container.innerHTML = "";
    const renderableSchedules = buildRenderableSchedules(
      schedules,
      config?.schedules || [],
      applications
    );
    if (!renderableSchedules.length) {
      container.hidden = true;
      if (empty) {
        empty.hidden = false;
      }
      return;
    }
    container.hidden = false;
    if (empty) {
      empty.hidden = true;
    }
    const fragment = document.createDocumentFragment();
    const scheduleTeams = config?.scheduleTeams && typeof config.scheduleTeams === "object"
      ? config.scheduleTeams
      : {};
    renderableSchedules.forEach((schedule) => {
      const element = this.createScheduleTeamRowElement();
      element.dataset.scheduleId = ensureString(schedule.id);
      const labelEl = element.querySelector('[data-role="schedule-label"]');
      if (labelEl) {
        labelEl.textContent = ensureString(schedule.label) || ensureString(schedule.date) || schedule.id || "日程";
      }
      const dateEl = element.querySelector('[data-role="schedule-date"]');
      if (dateEl) {
        const dateText = ensureString(schedule.date);
        dateEl.textContent = dateText;
        dateEl.hidden = !dateText;
      }
      const input = element.querySelector('[data-schedule-team-input]');
      if (input instanceof HTMLInputElement) {
        input.value = "";
        input.dataset.previousValue = "";
        const hasOverride = Object.prototype.hasOwnProperty.call(scheduleTeams, schedule.id);
        const entry = hasOverride ? scheduleTeams[schedule.id] : null;
        let overrideCount = null;
        if (entry) {
          if (Number.isFinite(entry?.teamCount)) {
            overrideCount = Math.max(0, Math.min(MAX_TEAM_COUNT, Math.floor(Number(entry.teamCount))));
          } else if (Array.isArray(entry?.teams)) {
            overrideCount = deriveTeamCountFromConfig(entry.teams);
          }
        }
        if (Number.isFinite(overrideCount)) {
          input.value = String(overrideCount);
          input.dataset.previousValue = String(overrideCount);
        }
      }
      fragment.append(element);
      this.updateScheduleTeamNote(element, schedule.id);
    });
    container.append(fragment);
  }
}
