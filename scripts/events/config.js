// config.js: イベント管理機能で利用する構成値と制御フラグを定義します。
export const STAGE_SEQUENCE = ["events", "schedules", "tabs"];

export const PANEL_CONFIG = {
  events: { stage: "events", requireEvent: false, requireSchedule: false },
  schedules: { stage: "schedules", requireEvent: true, requireSchedule: false },
  gl: { stage: "tabs", requireEvent: true, requireSchedule: false },
  "gl-faculties": { stage: "tabs", requireEvent: false, requireSchedule: false },
  operator: { stage: "tabs", requireEvent: true, requireSchedule: true },
  dictionary: { stage: "tabs", requireEvent: false, requireSchedule: false, dictionary: true },
  pickup: { stage: "tabs", requireEvent: false, requireSchedule: false },
  logs: { stage: "tabs", requireEvent: false, requireSchedule: false, logs: true }
};

/**
 * 番号キーとパネルの対応です（ここ1か所で決める。サイドバーの表示もここから作る）。
 * 画面に並ぶ順：ステップ（1 イベント・2 日程・3 テロップ操作）、このイベントのツール、共通のツール。
 */
export const SHORTCUT_KEY_TO_PANEL = Object.freeze({
  1: "events",
  2: "schedules",
  3: "operator",
  4: "gl",
  5: "gl-faculties",
  6: "dictionary",
  7: "pickup",
  8: "logs"
});

/** パネルの番号キー（無ければ ""） */
export function shortcutKeyForPanel(panelId) {
  const match = Object.entries(SHORTCUT_KEY_TO_PANEL).find(([, id]) => id === panelId);
  return match ? match[0] : "";
}

export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(", ");
