// logs-panel.js: 操作ログの取得と、更新の見張りです。画面（src/components/operator/LogsPanel.vue）は、src/operator/logs-state.js の状態から描かれます。
import { normalizeLogEntry } from "../log-entry.js";
import { logsState, setLogRows, LOGS_LOADER_STEPS } from "../../../src/operator/logs-state.js";
import { database, updateTriggerRef, onValue, ref, get, query, orderByChild, limitToLast } from "../../shared/firebase/client.js";
import { startAt } from "../../shared/firebase/sdk-database.js";
import { LOGS_HISTORY_PATH } from "../../shared/rtdb-paths.js";

const LOGS_FETCH_LIMIT = 2000;


function isLogsPanelVisible(app) {
  const panel = app?.dom?.logsPanel;
  return !!(panel && !panel.hasAttribute("hidden"));
}

function showLogsLoader() {
  logsState.loader.visible = true;
}

function hideLogsLoader() {
  logsState.loader.visible = false;
}

function maybeShowLogsLoader(app) {
  if (!app || app.logsLoaderCompleted) {
    return;
  }
  if (isLogsPanelVisible(app)) {
    showLogsLoader();
  }
}

function setLogsLoaderStep(app, stepIndex, { force = false } = {}) {
  if (!app) {
    return;
  }
  const steps = LOGS_LOADER_STEPS;
  const normalized = Math.max(0, Math.min(stepIndex, steps.length - 1));
  const current = logsState.loader.step;
  if (!force && normalized < current) {
    return;
  }
  logsState.loader.step = normalized;
  app.logsLoaderCompleted = normalized >= steps.length - 1;
  if (!app.logsLoaderCompleted) {
    maybeShowLogsLoader(app);
  }
}

function completeLogsLoader(app) {
  if (!app) {
    return;
  }
  setLogsLoaderStep(app, LOGS_LOADER_STEPS.length - 1, { force: true });
  app.logsLoaderCompleted = true;
  app.logsLoaded = true;
  hideLogsLoader();
}

function completeLogsLoaderIfReady(app) {
  if (!app) {
    return;
  }
  if (app.logsLoaderCompleted) {
    return;
  }
  if (app.logsLoaderHasData && app.logsLoaderMonitorReady) {
    completeLogsLoader(app);
  }
}

export function resetLogsLoader(app) {
  if (!app) {
    return;
  }
  app.logsLoaded = false;
  app.logsLoaderHasData = false;
  app.logsLoaderMonitorReady = false;
  app.logsLoaderCompleted = false;
  setLogsLoaderStep(app, 0, { force: true });
  hideLogsLoader();
}

const LOGS_SEARCH_DELAY_MS = 150;

function snapshotToRows(snapshot) {
  const exists = snapshot && typeof snapshot.exists === "function" ? snapshot.exists() : false;
  const branch = exists ? snapshot.val() : {};
  const rows = branch && typeof branch === "object"
    ? Object.entries(branch).map(([id, entry]) => normalizeLogEntry(id, entry))
    : [];
  rows.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  return rows;
}

/** 直近のログをまとめて取り直します（開いたとき・再読み込みのとき）。 */
export async function fetchLogs(app) {
  setLogsLoaderStep(app, 1);
  try {
    const logsQuery = query(ref(database, LOGS_HISTORY_PATH), orderByChild("timestamp"), limitToLast(LOGS_FETCH_LIMIT));
    const snapshot = await get(logsQuery);
    setLogRows(snapshotToRows(snapshot));
    app.logsStale = false;
    renderLogs(app);
  } catch (error) {
    console.error("ログの取得に失敗しました", error);
    hideLogsLoader();
    app.toast?.("ログの取得に失敗: " + (error?.message || "不明なエラー"), "error");
  }
}

/** 持っている最後のログより新しいものだけを取り、一覧の後ろに足します（更新の通知を受けたとき）。 */
export async function fetchNewLogs(app) {
  const current = logsState.rows;
  const lastTimestamp = current.length ? current[current.length - 1].timestamp || 0 : 0;
  if (!current.length || !lastTimestamp) {
    await fetchLogs(app);
    return;
  }
  try {
    const newQuery = query(ref(database, LOGS_HISTORY_PATH), orderByChild("timestamp"), startAt(lastTimestamp));
    const known = new Set(current.slice(-500).map((row) => row.id));
    const added = snapshotToRows(await get(newQuery)).filter((row) => !known.has(row.id));
    app.logsStale = false;
    if (!added.length) return;
    const merged = current.concat(added);
    setLogRows(merged.length > LOGS_FETCH_LIMIT ? merged.slice(-LOGS_FETCH_LIMIT) : merged);
  } catch (error) {
    console.error("ログの取得に失敗しました", error);
  }
}

/** 一覧を描いた（Vue が状態から描く）ことを、読み込み中の表示に伝えます。 */
export function renderLogs(app) {
  if (!app.logsLoaderHasData) {
    setLogsLoaderStep(app, 3);
  }
  app.logsLoaderHasData = true;
  completeLogsLoaderIfReady(app);
}

/** 検索欄の入力（打つたびではなく、少し止まってから絞り込む）。 */
export function scheduleRenderLogs(app, text = logsState.query) {
  logsState.query = text;
  if (app.logsSearchTimer) clearTimeout(app.logsSearchTimer);
  app.logsSearchTimer = setTimeout(() => {
    app.logsSearchTimer = null;
    logsState.appliedQuery = logsState.query;
  }, LOGS_SEARCH_DELAY_MS);
}

/** ログアウトのときなどに、取ったログと検索を空にします。 */
export function clearLogs() {
  setLogRows([]);
  logsState.query = "";
  logsState.appliedQuery = "";
}

/**
 * 操作ログのパネルが開いた・閉じたとき（events の画面のパネルの切り替えから）。
 * パネルの出し入れは events の画面（selection-state.js の開いているパネル）が決める。ここでは、開いたときにログを取る
 * （まだ取っていなければ全部、閉じている間に更新があればその分だけ）。
 * @param {boolean} active
 */
export function setLogsPanelActive(app, active) {
  if (!active) {
    hideLogsLoader();
    return;
  }
  if (!app.logsLoaded) {
    maybeShowLogsLoader(app);
  }
  if (logsState.rows.length === 0) {
    fetchLogs(app).catch((error) => console.error("ログの読み込みに失敗しました", error));
  } else if (app.logsStale) {
    fetchNewLogs(app).catch((error) => console.error("ログの読み込みに失敗しました", error));
  }
}

export function startLogsUpdateMonitor(app) {
  if (app.updateTriggerUnsubscribe) app.updateTriggerUnsubscribe();
  app.updateTriggerUnsubscribe = onValue(updateTriggerRef, (snapshot) => {
    if (!snapshot.exists()) return;
    // ログを閉じている間は取らない（開いたときに、閉じていた間の分だけ取る）
    if (!isLogsPanelVisible(app)) {
      app.logsStale = true;
      return;
    }
    if (app.logsUpdateTimer) clearTimeout(app.logsUpdateTimer);
    app.logsUpdateTimer = setTimeout(() => {
      app.logsUpdateTimer = null;
      fetchNewLogs(app);
    }, 150);
  });
  app.logsLoaderMonitorReady = true;
  setLogsLoaderStep(app, 4);
  completeLogsLoaderIfReady(app);
}
