// tool-coordinator.js: イベント向けツール同期のハブとなるコーディネーターモジュールです。
import { logError } from "./helpers.js";
import { OperatorToolManager } from "./panels/operator-panel.js";
import { PANEL_CONFIG } from "./config.js";
import { GlToolManager } from "./panels/gl-panel.js";
import { GlFacultyAdminManager } from "./panels/gl-faculties-panel.js";
import { prepareEmbeddedFrames, resetEmbeddedFrames } from "./tools/frame-utils.js";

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
    const ensure = (value) => String(value ?? "").trim();
    return [
      ensure(context.eventId),
      ensure(context.scheduleId),
      ensure(context.scheduleKey),
      ensure(context.eventName),
      ensure(context.scheduleLabel),
      ensure(context.location),
      ensure(context.startAt),
      ensure(context.endAt),
      ensure(context.committedScheduleId),
      ensure(context.committedScheduleLabel),
      ensure(context.committedScheduleKey),
      ensure(context.ownerUid)
    ].join("::");
  }

  async syncOperatorContext({ context: overrideContext = null, force = false, reason = "unspecified" } = {}) {
    const selectionContext = this.app?.getCurrentSelectionContext?.() || {};
    const baseContext = overrideContext && typeof overrideContext === "object"
      ? { ...overrideContext }
      : { ...selectionContext };
    const ensure = (value) => String(value ?? "").trim();
    const ownerUid = ensure(this.app?.currentUser?.uid);
    if (ownerUid) {
      baseContext.ownerUid = ownerUid;
    }
    const populateIfMissing = (key) => {
      if (ensure(baseContext[key])) {
        return;
      }
      const fallback = selectionContext[key];
      if (ensure(fallback)) {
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
    const committedScheduleId = ensure(baseContext.committedScheduleId);
    const getScheduleDetail = (id) => {
      if (!id || !this.app) {
        return null;
      }
      if (Array.isArray(this.app.schedules)) {
        return this.app.schedules.find((schedule) => ensure(schedule?.id) === id) || null;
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
      if (!ensure(baseContext.committedScheduleLabel)) {
        const fallbackLabel = ensure(selectionContext.committedScheduleLabel) ||
          ensure(this.app?.hostCommittedScheduleLabel);
        baseContext.committedScheduleLabel = fallbackLabel || ensure(committedSchedule?.label) || committedScheduleId;
      }
      if (!ensure(baseContext.scheduleId)) {
        baseContext.scheduleId = committedScheduleId;
      }
      if (!ensure(baseContext.scheduleLabel)) {
        baseContext.scheduleLabel = ensure(baseContext.committedScheduleLabel) ||
          ensure(committedSchedule?.label) ||
          committedScheduleId;
      }
      if (!ensure(baseContext.location)) {
        baseContext.location = ensure(selectionContext.location) || ensure(committedSchedule?.location);
      }
      if (!ensure(baseContext.startAt) && committedSchedule?.startAt) {
        baseContext.startAt = committedSchedule.startAt;
      }
      if (!ensure(baseContext.endAt) && committedSchedule?.endAt) {
        baseContext.endAt = committedSchedule.endAt;
      }
    }

    if (
      !ensure(baseContext.committedScheduleKey) &&
      ensure(baseContext.eventId) &&
      committedScheduleId &&
      typeof this.app?.derivePresenceScheduleKey === "function"
    ) {
      baseContext.committedScheduleKey = this.app.derivePresenceScheduleKey(
        baseContext.eventId,
        {
          scheduleId: committedScheduleId,
          scheduleLabel: baseContext.committedScheduleLabel
        },
        ensure(this.app?.firebaseManager?.hostPresenceSessionId)
      );
    }

    if (!ensure(baseContext.scheduleKey)) {
      const scheduleIdForKey = ensure(baseContext.scheduleId);
      const scheduleLabelForKey = ensure(baseContext.scheduleLabel);
      const eventIdForKey = ensure(baseContext.eventId);
      if ((scheduleIdForKey || scheduleLabelForKey) && typeof this.app?.derivePresenceScheduleKey === "function") {
        baseContext.scheduleKey = this.app.derivePresenceScheduleKey(
          eventIdForKey,
          { scheduleId: scheduleIdForKey, scheduleLabel: scheduleLabelForKey },
          ensure(this.app?.firebaseManager?.hostPresenceSessionId)
        );
      }
    }
    if (ensure(baseContext.scheduleId) && !ensure(baseContext.location)) {
      const scheduleDetail = getScheduleDetail(ensure(baseContext.scheduleId));
      if (scheduleDetail) {
        baseContext.location = ensure(scheduleDetail.location);
      }
    }
    // selectionConfirmedを設定: 日程が確定されている場合にtrue
    const finalCommittedScheduleId = ensure(baseContext.committedScheduleId);
    const hasCommittedSchedule = Boolean(finalCommittedScheduleId);
    const hasEventAndSchedule = Boolean(ensure(baseContext.eventId) && ensure(baseContext.scheduleId));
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
