// logs.js: 操作ログのパネルの動き（取る・新しい分を足す・検索・更新の見張り・読み込み中の表示）です。
// 画面（LogsPanel.vue）は logs-state.js の状態から描かれる。Firebase は src/services/operator-logs.js。
import { logsState, setLogRows, LOGS_LOADER_STEPS } from "./logs-state.js";
import { operatorSession } from "./operator-state.js";
import { showToast } from "./toast-state.js";
import { fetchRecentLogs, fetchLogsSince, watchLogUpdates } from "../services/operator-logs.js";

const LOGS_FETCH_LIMIT = 2000;
const LOGS_SEARCH_DELAY_MS = 150;
const LOGS_UPDATE_DELAY_MS = 150;
const LAST_STEP = LOGS_LOADER_STEPS.length - 1;

/** 見張りとタイマー、読み込み中の表示の進み具合（画面には出さない） */
const run = {
  /** パネルを開いているか（events の画面のパネルの切り替えから） */
  active: false,
  /** 閉じている間に更新があったか（開いたときに、その分だけ取る） */
  stale: false,
  loaded: false,
  hasData: false,
  monitorReady: false,
  completed: false,
  searchTimer: 0,
  updateTimer: 0,
  /** @type {null | (() => void)} */
  stopMonitor: null
};

// --- 読み込み中の表示 ---------------------------------------------------------

function setLoaderStep(stepIndex, { force = false } = {}) {
  const step = Math.max(0, Math.min(stepIndex, LAST_STEP));
  if (!force && step < logsState.loader.step) return;
  logsState.loader.step = step;
  run.completed = step >= LAST_STEP;
  if (!run.completed && run.active) logsState.loader.visible = true;
}

function completeLoaderIfReady() {
  if (run.completed || !run.hasData || !run.monitorReady) return;
  setLoaderStep(LAST_STEP, { force: true });
  run.loaded = true;
  logsState.loader.visible = false;
}

function markRendered() {
  if (!run.hasData) setLoaderStep(3);
  run.hasData = true;
  completeLoaderIfReady();
}

// --- 取る ---------------------------------------------------------------------

/** 直近のログをまとめて取り直します（開いたとき・再読み込みのとき）。 */
export async function fetchLogs() {
  setLoaderStep(1);
  try {
    setLogRows(await fetchRecentLogs(LOGS_FETCH_LIMIT));
    run.stale = false;
    markRendered();
  } catch (error) {
    console.error("ログの取得に失敗しました", error);
    logsState.loader.visible = false;
    showToast("ログの取得に失敗: " + (error?.message || "不明なエラー"), "error");
  }
}

/** 持っている最後のログより新しいものだけを取り、一覧の後ろに足します（更新の通知を受けたとき）。 */
async function fetchNewLogs() {
  const current = logsState.rows;
  const lastTimestamp = current.length ? current[current.length - 1].timestamp || 0 : 0;
  if (!lastTimestamp) {
    await fetchLogs();
    return;
  }
  try {
    const known = new Set(current.slice(-500).map((row) => row.id));
    const added = (await fetchLogsSince(lastTimestamp)).filter((row) => !known.has(row.id));
    run.stale = false;
    if (!added.length) return;
    const merged = current.concat(added);
    setLogRows(merged.length > LOGS_FETCH_LIMIT ? merged.slice(-LOGS_FETCH_LIMIT) : merged);
  } catch (error) {
    console.error("ログの取得に失敗しました", error);
  }
}

/** 検索欄の入力（打つたびではなく、少し止まってから絞り込む）。 */
export function searchLogs(text = logsState.query) {
  logsState.query = text;
  clearTimeout(run.searchTimer);
  run.searchTimer = setTimeout(() => {
    run.searchTimer = 0;
    logsState.appliedQuery = logsState.query;
  }, LOGS_SEARCH_DELAY_MS);
}

// --- 開く・閉じる・ログイン・ログアウト ------------------------------------------

/**
 * 操作ログのパネルが開いた・閉じたとき（events の画面のパネルの切り替えから）。
 * 開いたら、まだ取っていなければ全部、閉じている間に更新があればその分だけ取る（ログインしているときだけ）。
 * @param {boolean} active
 */
export function setLogsPanelActive(active) {
  run.active = active;
  if (!active) {
    logsState.loader.visible = false;
    return;
  }
  if (!operatorSession.isAuthorized) return;
  if (!run.loaded && !run.completed) logsState.loader.visible = true;
  const load = logsState.rows.length === 0 ? fetchLogs() : run.stale ? fetchNewLogs() : null;
  load?.catch((error) => console.error("ログの読み込みに失敗しました", error));
}

/** ログインしたとき：更新の見張りを始め、パネルを開いていればログを取る。 */
export function startLogs() {
  run.stopMonitor?.();
  run.stopMonitor = watchLogUpdates(() => {
    // ログを閉じている間は取らない（開いたときに、閉じていた間の分だけ取る）
    if (!run.active) {
      run.stale = true;
      return;
    }
    clearTimeout(run.updateTimer);
    run.updateTimer = setTimeout(() => {
      run.updateTimer = 0;
      fetchNewLogs();
    }, LOGS_UPDATE_DELAY_MS);
  });
  run.monitorReady = true;
  setLoaderStep(4);
  completeLoaderIfReady();
  setLogsPanelActive(run.active);
}

/** ログアウトしたとき：見張りとタイマーを止め、取ったログと検索・読み込み中の表示を初めに戻す。 */
export function stopLogs() {
  run.stopMonitor?.();
  run.stopMonitor = null;
  clearTimeout(run.updateTimer);
  clearTimeout(run.searchTimer);
  Object.assign(run, { stale: false, loaded: false, hasData: false, monitorReady: false, completed: false, updateTimer: 0, searchTimer: 0 });
  setLogRows([]);
  logsState.query = "";
  logsState.appliedQuery = "";
  setLoaderStep(0, { force: true });
  logsState.loader.visible = false;
}

/** パネル（LogsPanel.vue）に渡す操作 */
export const logsActions = { refresh: () => void fetchLogs(), search: (text) => searchLogs(text) };
