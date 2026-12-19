// config.js: イベント管理機能で利用する構成値と制御フラグを定義します。
export const STAGE_SEQUENCE = ["events", "schedules", "tabs"];

export const STAGE_INFO = {
  events: {
    title: "イベントの管理",
    description:
      "イベントを追加・編集・削除できます。イベントを選択し、次のステップへ引き継ぎます。"
  },
  schedules: {
    title: "日程の管理",
    description: "選択したイベントに紐づく日程を整理できます。日程を選択し、次のツールに引き継ぎます。"
  }
};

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

export const PANEL_STAGE_INFO = {
  events: STAGE_INFO.events,
  schedules: STAGE_INFO.schedules,
  gl: {
    title: "GLリストの管理",
    description:
      "GL応募フォームの設定を編集し、応募者の学部学科やシフト可否を確認しながら班割りステータスを更新できます。"
  },
  "gl-faculties": {
    title: "学部・学科設定",
    description:
      "GL応募フォームで共通利用する学部・学科の階層構造を編集し、イベント設定に反映できます。"
  },
  operator: {
    title: "テロップ操作パネル",
    description: "質問を選択・送出できます。"
  },
  dictionary: {
    title: "ルビ辞書管理",
    description: "登録語句の追加や更新が即座にディスプレイへ反映されます。"
  },
  pickup: {
    title: "Pick Up Question 管理",
    description: "Pick Up Question の候補を追加・編集し、ジャンルを整理できます。"
  },
  logs: {
    title: "操作ログ",
    description: "直近の操作履歴を確認し、異常を素早く検知できます。"
  }
};

export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(", ");
