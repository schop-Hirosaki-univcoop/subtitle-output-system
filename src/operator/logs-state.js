// logs-state.js: 操作ログのパネル（LogsPanel.vue）の状態です。
// 取得と更新の見張りは scripts/operator/panels/logs-panel.js が行い、ここに中身を入れます。
import { reactive, inject, markRaw } from "vue";

export const LOGS_KEY = Symbol("logs-actions");

/** 一覧に出すのは、新しいほうから最大この件数 */
export const LOGS_VIEW_LIMIT = 500;

export const LOGS_LOADER_STEPS = [
  { label: "初期化", message: "操作ログパネルを初期化しています…" },
  { label: "取得", message: "操作ログを取得しています…" },
  { label: "検索適用", message: "検索条件を適用しています…" },
  { label: "描画", message: "ログ一覧を描画しています…" },
  { label: "監視開始", message: "更新通知を監視しています…" },
  { label: "完了", message: "準備が整いました！" }
];

/**
 * 検索の言葉で絞り込み、新しいほうから limit 件にします（古い順のまま）。
 * @param {Array<{searchText:string}>} rows normalizeLogEntry で作ったログ（古い順）
 * @param {string} query
 */
export function filterLogs(rows, query, limit = LOGS_VIEW_LIMIT) {
  const list = Array.isArray(rows) ? rows : [];
  const text = String(query || "").trim().toLowerCase();
  const matched = text ? list.filter((row) => (row.searchText ?? "").includes(text)) : list;
  return matched.length > limit ? matched.slice(-limit) : matched;
}

export const logsState = reactive({
  /** 取ったログ（古い順）。1件ずつは見張らない */
  rows: markRaw([]),
  /** 検索欄の言葉（打つたび） */
  query: "",
  /** 絞り込みに使っている言葉（打つのが少し止まってから） */
  appliedQuery: "",
  /** 新しいログが届いたら、いちばん下へ */
  autoScroll: true,
  /** 読み込み中の表示 */
  loader: { visible: false, step: 0 }
});

/** 取ったログを入れます（1件ずつは見張らない） */
export function setLogRows(rows) {
  logsState.rows = markRaw(Array.isArray(rows) ? rows : []);
}

/** @returns {{ refresh: () => void, search: (text: string) => void }} */
export function useLogsActions() {
  return inject(LOGS_KEY);
}
