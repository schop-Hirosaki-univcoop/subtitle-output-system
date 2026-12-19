// dom.js: イベント管理画面向けのDOMユーティリティとテンプレート生成を担当します。
/**
 * イベント管理画面で参照する主要なDOM要素を一括で収集します。
 * null安全性を高め、呼び出し元でのクエリ重複を避けるために利用します。
 * @returns {Record<string, HTMLElement|null|Element[]>}
 */
export function queryDom() {
  return {
    main: document.getElementById("events-main"),
    flowStage: document.querySelector(".flow-stage"),
    flowStagePanels: document.getElementById("flow-stage-panels"),
    chatContainer: document.querySelector(".events-chat"),
    sidebarContainer: document.getElementById("events-sidebar"),
    eventsModule: document.querySelector('[data-panel="events"]'),
    schedulesModule: document.querySelector('[data-panel="schedules"]'),
    printPreviewDialog: document.getElementById("print-dialog"),
    printPreview: document.getElementById("print-preview"),
    printPreviewFrame: document.getElementById("print-preview-frame"),
    printPreviewMeta: document.getElementById("print-preview-meta"),
    printPreviewNote: document.getElementById("print-preview-note"),
    printPreviewPrintButton: document.getElementById("print-preview-print"),
    printPreviewCloseButton: document.getElementById("print-preview-close"),
    printSettingsForm: document.getElementById("print-settings-form"),
    printPaperSizeInput: document.getElementById("print-paper-size"),
    printCustomWidthInput: document.getElementById("print-custom-width"),
    printCustomHeightInput: document.getElementById("print-custom-height"),
    printOrientationInput: document.getElementById("print-orientation"),
    printMarginInput: document.getElementById("print-margin"),
    printShowHeaderInput: document.getElementById("print-show-header"),
    printRepeatHeaderInput: document.getElementById("print-repeat-header"),
    printShowPageNumberInput: document.getElementById("print-show-page-number"),
    printShowDateInput: document.getElementById("print-show-date"),
    printShowTimeInput: document.getElementById("print-show-time"),
    printShowPhoneInput: document.getElementById("print-show-phone"),
    printShowEmailInput: document.getElementById("print-show-email"),
    fullscreenPromptDialog: document.getElementById("flow-fullscreen-dialog"),
    metaNote: document.getElementById("events-meta"),
    scheduleNextButton: document.querySelector('[data-panel="schedules"] [data-flow-nav-target="operator"]'),
    eventDialog: document.getElementById("flow-event-dialog"),
    scheduleDialog: document.getElementById("flow-schedule-dialog"),
    scheduleConflictDialog: document.getElementById("flow-schedule-conflict-dialog"),
    confirmDialog: document.getElementById("flow-confirm-dialog"),
    internalStaffRegistrationDialog: document.getElementById("flow-internal-staff-registration-dialog"),
    glPanel: document.getElementById("flow-panel-gl"),
    operatorPanel: document.getElementById("flow-panel-operator"),
    dictionaryPanel: document.getElementById("op-dictionary-panel"),
    pickupPanel: document.getElementById("op-pickup-panel"),
    logsPanel: document.getElementById("op-logs-panel"),
    operatorTool: document.getElementById("operator-tool"),
    chatPanel: document.getElementById("flow-chat-panel"),
    chatMobileToggle: document.getElementById("events-chat-toggle"),
    chatMobileBadge: document.getElementById("events-chat-badge"),
    chatMobileBadgeText: document.getElementById("events-chat-badge-text"),
    // チャットの中身は Vue が描く。入力欄とスクロールは、マウントのあとで入れ直す（src/events/mount.js）
    chatScroll: document.getElementById("flow-chat-scroll"),
    chatInput: document.getElementById("flow-chat-input"),
    glFacultyPanel: document.getElementById("flow-panel-gl-faculties"),
    navigationButtons: Array.from(document.querySelectorAll("[data-flow-nav-target]")),
    mobileToggleButtons: Array.from(document.querySelectorAll("[data-mobile-target]")),
    mobileCloseButtons: Array.from(document.querySelectorAll("[data-mobile-close]")),
    mobileOverlay: document.getElementById("events-mobile-overlay")
  };
}
