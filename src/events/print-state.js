// print-state.js: 印刷の設定のフォーム（PrintDialog.vue）の状態です。設定は localStorage に覚える。
import { reactive } from "vue";
import {
  DEFAULT_PRINT_SETTINGS,
  PRINT_SETTING_STORAGE_KEY,
  normalizePrintSettings
} from "../../scripts/shared/print-utils.js";

/** 覚えている設定（無ければ決まりの設定） */
export function loadPrintSettings(storage = globalThis.localStorage) {
  try {
    const stored = storage?.getItem(PRINT_SETTING_STORAGE_KEY);
    return stored ? normalizePrintSettings(JSON.parse(stored), DEFAULT_PRINT_SETTINGS) : DEFAULT_PRINT_SETTINGS;
  } catch (error) {
    console.warn("印刷の設定を読めませんでした", error);
    return DEFAULT_PRINT_SETTINGS;
  }
}

/**
 * フォームの値を、印刷に使う設定にします。見出しを出さないなら、見出しのくり返しも無し。
 * @param {object} form
 * @param {object} fallback 足りない項目に使う設定
 */
export function settingsFromForm(form, fallback = DEFAULT_PRINT_SETTINGS) {
  return normalizePrintSettings({ ...form, repeatHeader: form.showHeader === false ? false : form.repeatHeader }, fallback);
}

const initial = loadPrintSettings();

export const printState = reactive({
  /** フォームの値（normalizePrintSettings の形） */
  form: { ...initial, repeatHeader: initial.repeatHeader && initial.showHeader }
});
