// print.js: events の画面の印刷（プレビューのダイアログ。PrintDialog.vue）です。
// 印刷するのは3種類：イベントの一覧（Ctrl/⌘+P・「印刷」）、GL のシフト表、GL のスタッフの一覧。
// 中身の HTML は scripts/shared/print-utils.js（イベントの一覧）と src/events/gl-panel.js（GL）が作り、
// iframe へ描いて印刷するのは scripts/shared/print-preview.js。
import { watch } from "vue";
import {
  DEFAULT_PRINT_SETTINGS,
  PRINT_SETTING_STORAGE_KEY,
  normalizePrintSettings,
  buildEventSelectionPrintHtml,
  logPrintInfo,
  logPrintWarn
} from "../../scripts/shared/print-utils.js";
import { DEFAULT_PREVIEW_NOTE, DEFAULT_LOAD_TIMEOUT_MS, createPrintPreviewController } from "../../scripts/shared/print-preview.js";
import { buildShiftTablePrintPreview, buildStaffPrintPreview } from "./gl-panel.js";
import { printState, settingsFromForm } from "./print-state.js";
import { selectionState } from "./selection-state.js";
import { openDialog, closeDialog } from "./dialog-state.js";
import { showFlowAlert } from "./flow-alert.js";

const DIALOG_ID = "print-dialog";
const NO_EVENTS_MESSAGE = "印刷できるイベントがありません。まずはイベントを登録してください。";

let controller = null;
/** @type {"events" | "glShift" | "glStaff"} いまプレビューしているもの（設定を変えたときに作り直す） */
let mode = "events";
let settings = DEFAULT_PRINT_SETTINGS;

const byId = (id) => document.getElementById(id);

function saveSettings(next) {
  settings = normalizePrintSettings(next, DEFAULT_PRINT_SETTINGS);
  try {
    localStorage.setItem(PRINT_SETTING_STORAGE_KEY, JSON.stringify(settings));
  } catch (error) {
    logPrintWarn("Failed to persist event print settings", error);
  }
  return settings;
}

function buildPreview(printSettings) {
  if (mode === "glShift" || mode === "glStaff") {
    const preview =
      mode === "glStaff"
        ? buildStaffPrintPreview({ printSettings, scheduleId: selectionState.selectedScheduleId })
        : buildShiftTablePrintPreview({ printSettings });
    return preview?.html ? preview : { unavailable: preview?.message || "印刷できるシフト情報がありません。" };
  }
  const events = selectionState.events;
  if (!events.length) return { unavailable: NO_EVENTS_MESSAGE };
  return buildEventSelectionPrintHtml({ events, generatedAt: new Date(), printOptions: printSettings });
}

function reveal() {
  controller?.setVisibility(true);
  openDialog(DIALOG_ID);
}

/** 印刷できないとき：知らせを出し、印刷のボタンを押せなくする */
function showUnavailable(message) {
  controller.setVisibility(true);
  controller.setNote(message, { forceAnnounce: true, politeness: "assertive", role: "alert" });
  const button = byId("print-preview-print");
  if (button) {
    button.disabled = true;
    delete button.dataset.popupFallback;
  }
}

/**
 * フォームの設定を覚え、いまのもの（nextMode を渡せば、それに変える）のプレビューを作り直します。
 * @returns {boolean} プレビューを作れたか
 */
export function refreshPrintPreview({ forceReveal = true, quiet = false, nextMode } = {}) {
  if (!controller) return false;
  mode = nextMode || mode;
  const printSettings = saveSettings(settingsFromForm(printState.form, settings));
  const preview = buildPreview(printSettings);
  if (preview.unavailable) {
    if (forceReveal && mode !== "events") reveal();
    showUnavailable(preview.unavailable);
    if (mode === "events") {
      const meta = byId("print-preview-meta");
      if (meta) meta.textContent = "";
      if (!quiet) showFlowAlert(preview.unavailable);
    }
    return false;
  }
  if (!preview.html) return false;
  if (forceReveal) reveal();
  return controller.renderPreview({
    html: preview.html,
    metaText: preview.metaText,
    title: preview.docTitle,
    autoPrint: false,
    printSettings
  });
}

/** イベントの一覧を印刷する */
export function printEvents() {
  reveal();
  if (refreshPrintPreview({ nextMode: "events" })) {
    logPrintInfo("Triggered event selection print", { eventCount: selectionState.events.length });
  }
}

/** GL のシフト表を印刷する */
export function printGlShift() {
  return refreshPrintPreview({ nextMode: "glShift" });
}

/** GL のスタッフの一覧を印刷する */
export function printGlStaff() {
  return refreshPrintPreview({ nextMode: "glStaff" });
}

/** プレビューを印刷する */
export function printFromPreview() {
  const button = byId("print-preview-print");
  if (!button || button.disabled) return;
  controller?.printPreview({ showAlertOnFailure: true });
}

export function closePrint() {
  if (!controller) return;
  controller.reset();
  controller.setVisibility(false);
}

/** プレビューの仕組みを用意します（EventsApp.vue が描いたあとに1回だけ呼ぶ）。止める関数を返す */
export function initPrint() {
  settings = settingsFromForm(printState.form);
  controller = createPrintPreviewController({
    previewContainer: byId("print-preview"),
    previewFrame: byId("print-preview-frame"),
    previewMeta: byId("print-preview-meta"),
    previewNote: byId("print-preview-note"),
    previewPrintButton: byId("print-preview-print"),
    previewDialog: byId(DIALOG_ID),
    defaultNote: DEFAULT_PREVIEW_NOTE,
    loadTimeoutMs: DEFAULT_LOAD_TIMEOUT_MS,
    defaultSettings: () => settings,
    normalizeSettings: (value, fallback) => normalizePrintSettings(value, fallback),
    openDialog: (element) => openDialog(element.id),
    closeDialog: (element) => closeDialog(element.id)
  });
  // 見出しを出さないなら、見出しのくり返しも外す
  const stop = watch(
    () => printState.form.showHeader,
    (showHeader) => {
      if (!showHeader) printState.form.repeatHeader = false;
    }
  );
  return () => {
    stop();
    controller = null;
  };
}
