// print-manager.js: events の画面の印刷（プレビューのダイアログ）を受け持ちます。
// 印刷するのは3種類：イベントの一覧（Ctrl/⌘+P・「印刷」）、GL のシフト表、GL のスタッフの一覧。
// 用紙などの設定はダイアログのフォームで変え、localStorage に覚える。中身の HTML は scripts/shared/print-utils.js が作る。
import {
  DEFAULT_PRINT_SETTINGS,
  PRINT_SETTING_STORAGE_KEY,
  normalizePrintSettings,
  buildEventSelectionPrintHtml,
  logPrintInfo,
  logPrintWarn
} from "../../shared/print-utils.js";
import { DEFAULT_PREVIEW_NOTE, DEFAULT_LOAD_TIMEOUT_MS, createPrintPreviewController } from "../../shared/print-preview.js";

const NO_EVENTS_MESSAGE = "印刷できるイベントがありません。まずはイベントを登録してください。";

/** 設定のフォームの入力と、設定の項目の対応（checked はチェックボックス） */
const SETTING_FIELDS = [
  ["printPaperSizeInput", "paperSize", "value"],
  ["printOrientationInput", "orientation", "value"],
  ["printMarginInput", "margin", "value"],
  ["printCustomWidthInput", "customWidth", "value"],
  ["printCustomHeightInput", "customHeight", "value"],
  ["printShowHeaderInput", "showHeader", "checked"],
  ["printRepeatHeaderInput", "repeatHeader", "checked"],
  ["printShowPageNumberInput", "showPageNumbers", "checked"],
  ["printShowDateInput", "showDate", "checked"],
  ["printShowTimeInput", "showTime", "checked"],
  ["printShowPhoneInput", "showPhone", "checked"],
  ["printShowEmailInput", "showEmail", "checked"]
];

export class EventPrintManager {
  /** @param {import('../app.js').EventAdminApp} app */
  constructor(app) {
    this.app = app;
    this.settings = DEFAULT_PRINT_SETTINGS;
    this.controller = null;
    /** @type {"events" | "glShift" | "glStaff"} いまプレビューしているもの（設定を変えたときに作り直す） */
    this.mode = "events";
  }

  get dom() {
    return this.app.dom;
  }

  /** 覚えている設定をフォームに入れ、プレビューとフォームの操作を結びます */
  setup() {
    const dom = this.dom;
    this.settings = this.loadSettings();
    this.applySettingsToForm(this.settings);

    const syncHeaderControls = () => {
      if (!dom.printShowHeaderInput || !dom.printRepeatHeaderInput) return;
      const enabled = Boolean(dom.printShowHeaderInput.checked);
      dom.printRepeatHeaderInput.disabled = !enabled;
      if (!enabled) dom.printRepeatHeaderInput.checked = false;
    };
    const syncCustomSizeVisibility = () => {
      if (!dom.printPaperSizeInput || !dom.printCustomSizeField) return;
      dom.printCustomSizeField.hidden = dom.printPaperSizeInput.value !== "Custom";
    };

    this.controller = createPrintPreviewController({
      previewContainer: dom.printPreview,
      previewFrame: dom.printPreviewFrame,
      previewMeta: dom.printPreviewMeta,
      previewNote: dom.printPreviewNote,
      previewPrintButton: dom.printPreviewPrintButton,
      previewDialog: dom.printPreviewDialog,
      defaultNote: DEFAULT_PREVIEW_NOTE,
      loadTimeoutMs: DEFAULT_LOAD_TIMEOUT_MS,
      defaultSettings: () => this.settings || DEFAULT_PRINT_SETTINGS,
      normalizeSettings: (settings, fallback) => normalizePrintSettings(settings, fallback),
      openDialog: (element) => this.app.openDialog(element),
      closeDialog: (element) => this.app.closeDialog(element)
    });

    syncHeaderControls();
    syncCustomSizeVisibility();
    dom.printShowHeaderInput?.addEventListener("change", syncHeaderControls);
    dom.printPaperSizeInput?.addEventListener("change", syncCustomSizeVisibility);
    dom.printSettingsForm?.addEventListener("change", () => {
      this.updatePreview({ forceReveal: true, quiet: true });
    });
    dom.printSettingsForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.updatePreview({ forceReveal: true });
    });
    dom.printPreviewCloseButton?.addEventListener("click", () => this.close());
    dom.printPreviewPrintButton?.addEventListener("click", () => {
      if (dom.printPreviewPrintButton.disabled) return;
      this.controller?.printPreview({ showAlertOnFailure: true });
    });
  }

  // --- 設定 ------------------------------------------------------------------

  loadSettings() {
    try {
      const stored = typeof localStorage !== "undefined" ? localStorage.getItem(PRINT_SETTING_STORAGE_KEY) : null;
      if (!stored) return DEFAULT_PRINT_SETTINGS;
      const settings = normalizePrintSettings(JSON.parse(stored), DEFAULT_PRINT_SETTINGS);
      logPrintInfo("Event print settings loaded", { paperSize: settings.paperSize, margin: settings.margin });
      return settings;
    } catch (error) {
      logPrintWarn("Failed to load event print settings", error);
      return DEFAULT_PRINT_SETTINGS;
    }
  }

  saveSettings(settings) {
    this.settings = normalizePrintSettings(settings, DEFAULT_PRINT_SETTINGS);
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(PRINT_SETTING_STORAGE_KEY, JSON.stringify(this.settings));
        logPrintInfo("Event print settings saved", { paperSize: this.settings.paperSize, margin: this.settings.margin });
      }
    } catch (error) {
      logPrintWarn("Failed to persist event print settings", error);
    }
    return this.settings;
  }

  applySettingsToForm(settings) {
    const normalized = normalizePrintSettings(settings, DEFAULT_PRINT_SETTINGS);
    for (const [domKey, key, prop] of SETTING_FIELDS) {
      const input = this.dom[domKey];
      if (input) input[prop] = normalized[key];
    }
    // 見出しを出さないなら、くり返しも無し
    if (this.dom.printRepeatHeaderInput) {
      this.dom.printRepeatHeaderInput.checked = normalized.repeatHeader && normalized.showHeader;
      this.dom.printRepeatHeaderInput.disabled = !normalized.showHeader;
    }
  }

  readSettingsFromForm() {
    const settings = {};
    for (const [domKey, key, prop] of SETTING_FIELDS) {
      const input = this.dom[domKey];
      settings[key] = input ? input[prop] : undefined;
    }
    if (settings.showHeader === false) settings.repeatHeader = false;
    const normalized = normalizePrintSettings(settings, this.settings || DEFAULT_PRINT_SETTINGS);
    logPrintInfo("Read event print settings from form", normalized);
    return normalized;
  }

  // --- プレビュー --------------------------------------------------------------

  /** イベントの一覧を印刷する */
  printEvents() {
    this.reveal();
    if (this.updatePreview({ forceReveal: true, mode: "events" })) {
      logPrintInfo("Triggered event selection print", { eventCount: this.app.events.length });
    }
  }

  /** GL のシフト表を印刷する */
  printGlShift() {
    return this.printGl("glShift", "GL print requested but preview controller is unavailable");
  }

  /** GL のスタッフの一覧を印刷する */
  printGlStaff() {
    return this.printGl("glStaff", "Staff print requested but preview controller is unavailable");
  }

  printGl(mode, unavailableMessage) {
    if (!this.controller || !this.app.tools?.gl) {
      logPrintWarn(unavailableMessage);
      return false;
    }
    return this.updatePreview({ forceReveal: true, mode });
  }

  close() {
    if (!this.controller) return;
    this.controller.reset();
    this.controller.setVisibility(false);
  }

  reveal() {
    if (!this.dom.printPreviewDialog) {
      logPrintWarn("Print preview dialog is missing; cannot reveal preview");
      return;
    }
    this.controller?.setVisibility(true);
    // フォールバックとして必ずダイアログを開く
    this.app.openDialog(this.dom.printPreviewDialog);
  }

  /** 印刷できないとき：知らせを出し、印刷のボタンを押せなくする */
  showUnavailable(message) {
    this.controller.setVisibility(true);
    this.controller.setNote(message, { forceAnnounce: true, politeness: "assertive", role: "alert" });
    const button = this.dom.printPreviewPrintButton;
    if (button) {
      button.disabled = true;
      delete button.dataset.popupFallback;
    }
  }

  /**
   * フォームの設定を覚え、いまのもの（mode を渡せば、それに変える）のプレビューを作り直します。
   * @returns {boolean} プレビューを作れたか
   */
  updatePreview({ forceReveal = false, quiet = false, mode } = {}) {
    if (!this.controller) return false;
    this.mode = mode || this.mode || "events";
    const printSettings = this.saveSettings(this.readSettingsFromForm());
    const preview = this.buildPreview(printSettings);
    if (preview.unavailable) {
      if (forceReveal && this.mode !== "events") this.reveal();
      this.showUnavailable(preview.unavailable);
      if (this.mode === "events") {
        if (this.dom.printPreviewMeta) this.dom.printPreviewMeta.textContent = "";
        if (!quiet) this.app.showAlert(preview.unavailable);
      }
      return false;
    }
    if (!preview.html) return false;
    if (forceReveal) this.reveal();
    return this.controller.renderPreview({
      html: preview.html,
      metaText: preview.metaText,
      title: preview.docTitle,
      autoPrint: false,
      printSettings
    });
  }

  /** @returns {{ html?: string, metaText?: string, docTitle?: string, unavailable?: string }} */
  buildPreview(printSettings) {
    if (this.mode === "glShift" || this.mode === "glStaff") {
      const gl = this.app.tools?.gl;
      if (!gl) {
        logPrintWarn("GL print requested but GL tool is unavailable");
        return {};
      }
      const preview = this.mode === "glStaff"
        ? gl.buildStaffPrintPreview({ printSettings, scheduleId: this.app.selectedScheduleId })
        : gl.buildShiftTablePrintPreview({ printSettings });
      return preview?.html ? preview : { unavailable: preview?.message || "印刷できるシフト情報がありません。" };
    }
    const events = Array.isArray(this.app.events) ? this.app.events : [];
    if (!events.length) return { unavailable: NO_EVENTS_MESSAGE };
    return buildEventSelectionPrintHtml({ events, generatedAt: new Date(), printOptions: printSettings });
  }
}
