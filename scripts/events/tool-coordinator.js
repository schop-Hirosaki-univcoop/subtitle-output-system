// tool-coordinator.js: イベント向けツール同期のハブとなるコーディネーターモジュールです。
import { logError } from "./helpers.js";
import { OperatorToolManager } from "./panels/operator-panel.js";
import { PANEL_CONFIG } from "./config.js";
import { GlToolManager } from "./panels/gl-panel.js";
import { GlFacultyAdminManager } from "./panels/gl-faculties-panel.js";
import { prepareEmbeddedFrames, resetEmbeddedFrames } from "./tools/frame-utils.js";
import { ensureString } from "../shared/text.js";

export class ToolCoordinator {
  constructor(app) {
    this.app = app;
    this.operator = new OperatorToolManager(app);
    this.gl = new GlToolManager(app);
    this.glFaculties = new GlFacultyAdminManager(app);
    // 日程の選択が変わったが、まだ埋め込みツールへ反映していない（ツールのパネルを開いたときに反映する）
    this.pendingSync = false;
    this.lastOperatorContextSignature = null;
  }

  resetFlowState() {
    resetEmbeddedFrames();
    this.pendingSync = false;
    this.operator.resetFlowState();
    this.gl.resetFlowState();
    this.glFaculties.resetFlowState();
    this.prepareFrames();
    this.lastOperatorContextSignature = null;
  }

  resetContext(options) {
    this.pendingSync = false;
    this.gl.resetContext(options);
    this.glFaculties.resetContext(options);
    this.lastOperatorContextSignature = null;
    this.syncOperatorContext({
      context: {
        eventId: "",
        scheduleId: "",
        eventName: "",
        scheduleLabel: "",
        location: "",
        startAt: "",
        endAt: ""
      },
      force: true,
      reason: "reset-context"
    }).catch((error) => logError("Failed to reset operator context", error));
  }

  prepareFrames() {
    prepareEmbeddedFrames(this.app.dom);
  }

  isPendingSync() {
    return this.pendingSync;
  }

  setPendingSync(flag) {
    const previous = this.pendingSync;
    this.pendingSync = Boolean(flag);
    if (previous !== this.pendingSync) {
    }
  }

  /**
   * 日程の選択が変わったときに呼びます。
   * ツールのパネル（日程が必要なもの）を開いていれば、すぐに同期すべきなので true を返します。
   * そうでなければ同期を保留し、パネルを開いたときに同期します。
   */
  prepareContextForSelection() {
    const selection = this.app.getCurrentSelectionContext();
    const hasSelection = Boolean(selection?.eventId && selection?.scheduleId);
    const activeConfig = PANEL_CONFIG[this.app.activePanel] || PANEL_CONFIG.events;
    const shouldSyncImmediately = hasSelection && activeConfig.stage === "tabs" && Boolean(activeConfig.requireSchedule);
    this.pendingSync = hasSelection && !shouldSyncImmediately;
    this.syncOperatorContext({ reason: "prepare-selection" }).catch((error) =>
      logError("Failed to sync operator context", error)
    );
    if (shouldSyncImmediately) {
      this.syncEmbeddedTools({ reason: "prepare-selection" }).catch((error) =>
        logError("Failed to sync tools", error)
      );
    }
    return shouldSyncImmediately;
  }

  async syncEmbeddedTools({ reason = "unspecified" } = {}) {
    this.prepareFrames();
    this.pendingSync = false;
    await this.syncOperatorContext({ reason: "embedded-sync" });
  }

  preloadOperatorGlobals() {
    return this.operator.preloadGlobals();
  }

  setDrawerState(state) {
    return this.operator.setDrawerState(state);
  }

  buildOperatorContextSignature(context = {}) {
    return [
      ensureString(context.eventId),
      ensureString(context.scheduleId),
      ensureString(context.scheduleKey),
      ensureString(context.eventName),
      ensureString(context.scheduleLabel),
      ensureString(context.location),
      ensureString(context.startAt),
      ensureString(context.endAt),
      ensureString(context.committedScheduleId),
      ensureString(context.committedScheduleLabel),
      ensureString(context.committedScheduleKey),
      ensureString(context.ownerUid)
    ].join("::");
  }

  async syncOperatorContext({ context: overrideContext = null, force = false, reason = "unspecified" } = {}) {
    const selectionContext = this.app?.getCurrentSelectionContext?.() || {};
    const baseContext = overrideContext && typeof overrideContext === "object"
      ? { ...overrideContext }
      : { ...selectionContext };
    const ownerUid = ensureString(this.app?.currentUser?.uid);
    if (ownerUid) {
      baseContext.ownerUid = ownerUid;
    }
    const populateIfMissing = (key) => {
      if (ensureString(baseContext[key])) {
        return;
      }
      const fallback = selectionContext[key];
      if (ensureString(fallback)) {
        baseContext[key] = fallback;
      }
    };
    populateIfMissing("eventId");
    populateIfMissing("scheduleId");
    populateIfMissing("scheduleKey");
    populateIfMissing("scheduleLabel");
    populateIfMissing("location");
    populateIfMissing("startAt");
    populateIfMissing("endAt");
    populateIfMissing("committedScheduleId");
    populateIfMissing("committedScheduleLabel");
    populateIfMissing("committedScheduleKey");
    const committedScheduleId = ensureString(baseContext.committedScheduleId);
    const getScheduleDetail = (id) => {
      if (!id || !this.app) {
        return null;
      }
      if (Array.isArray(this.app.schedules)) {
        return this.app.schedules.find((schedule) => ensureString(schedule?.id) === id) || null;
      }
      if (typeof this.app.getSchedule === "function") {
        try {
          return this.app.getSchedule(id) || null;
        } catch (error) {
          // Ignore lookup errors and fall back to other strategies.
        }
      }
      return null;
    };

    const committedSchedule = committedScheduleId ? getScheduleDetail(committedScheduleId) : null;

    if (committedScheduleId) {
      if (!ensureString(baseContext.committedScheduleLabel)) {
        const fallbackLabel = ensureString(selectionContext.committedScheduleLabel) ||
          ensureString(this.app?.hostCommittedScheduleLabel);
        baseContext.committedScheduleLabel = fallbackLabel || ensureString(committedSchedule?.label) || committedScheduleId;
      }
      if (!ensureString(baseContext.scheduleId)) {
        baseContext.scheduleId = committedScheduleId;
      }
      if (!ensureString(baseContext.scheduleLabel)) {
        baseContext.scheduleLabel = ensureString(baseContext.committedScheduleLabel) ||
          ensureString(committedSchedule?.label) ||
          committedScheduleId;
      }
      if (!ensureString(baseContext.location)) {
        baseContext.location = ensureString(selectionContext.location) || ensureString(committedSchedule?.location);
      }
      if (!ensureString(baseContext.startAt) && committedSchedule?.startAt) {
        baseContext.startAt = committedSchedule.startAt;
      }
      if (!ensureString(baseContext.endAt) && committedSchedule?.endAt) {
        baseContext.endAt = committedSchedule.endAt;
      }
    }

    if (
      !ensureString(baseContext.committedScheduleKey) &&
      ensureString(baseContext.eventId) &&
      committedScheduleId &&
      typeof this.app?.derivePresenceScheduleKey === "function"
    ) {
      baseContext.committedScheduleKey = this.app.derivePresenceScheduleKey(
        baseContext.eventId,
        {
          scheduleId: committedScheduleId,
          scheduleLabel: baseContext.committedScheduleLabel
        },
        ensureString(this.app?.firebaseManager?.hostPresenceSessionId)
      );
    }

    if (!ensureString(baseContext.scheduleKey)) {
      const scheduleIdForKey = ensureString(baseContext.scheduleId);
      const scheduleLabelForKey = ensureString(baseContext.scheduleLabel);
      const eventIdForKey = ensureString(baseContext.eventId);
      if ((scheduleIdForKey || scheduleLabelForKey) && typeof this.app?.derivePresenceScheduleKey === "function") {
        baseContext.scheduleKey = this.app.derivePresenceScheduleKey(
          eventIdForKey,
          { scheduleId: scheduleIdForKey, scheduleLabel: scheduleLabelForKey },
          ensureString(this.app?.firebaseManager?.hostPresenceSessionId)
        );
      }
    }
    if (ensureString(baseContext.scheduleId) && !ensureString(baseContext.location)) {
      const scheduleDetail = getScheduleDetail(ensureString(baseContext.scheduleId));
      if (scheduleDetail) {
        baseContext.location = ensureString(scheduleDetail.location);
      }
    }
    // selectionConfirmedを設定: 日程が確定されている場合にtrue
    const finalCommittedScheduleId = ensureString(baseContext.committedScheduleId);
    const hasCommittedSchedule = Boolean(finalCommittedScheduleId);
    const hasEventAndSchedule = Boolean(ensureString(baseContext.eventId) && ensureString(baseContext.scheduleId));
    baseContext.selectionConfirmed = hasCommittedSchedule || (hasEventAndSchedule && this.app?.scheduleSelectionCommitted === true);
    const signature = this.buildOperatorContextSignature(baseContext);
    const alreadyApplied = signature === this.lastOperatorContextSignature;
    if (!force && alreadyApplied) {
      return;
    }
    this.lastOperatorContextSignature = signature;
    try {
      await this.operator.applyContext(baseContext);
    } catch (error) {
      this.lastOperatorContextSignature = null;
      logError("Failed to sync operator context", error);
    }
  }
}
