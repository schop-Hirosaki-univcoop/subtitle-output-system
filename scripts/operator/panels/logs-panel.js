// logs-panel.js: 操作ログパネルの実装です。 操作ログの取得・整形・表示を司るモジュールです。
import { LOGS_STATE_KEY } from "../constants.js";
import { escapeHtml } from "../utils.js";
import { normalizeLogEntry } from "../log-entry.js";
import { database, updateTriggerRef, onValue, ref, get, query, orderByChild, limitToLast } from "../firebase.js";
import { startAt } from "../../shared/firebase/sdk-database.js";
import { LOGS_HISTORY_PATH } from "../../shared/rtdb-paths.js";

const LOGS_LOADER_STEPS = [
  { label: "初期化", message: "操作ログパネルを初期化しています…" },
  { label: "取得", message: "操作ログを取得しています…" },
  { label: "検索適用", message: "検索条件を適用しています…" },
  { label: "描画", message: "ログ一覧を描画しています…" },
  { label: "監視開始", message: "更新通知を監視しています…" },
  { label: "完了", message: "準備が整いました！" }
];
const LOGS_FETCH_LIMIT = 2000;


function ensureLogsLoader(app) {
  if (!app) {
    return;
  }
  if (typeof app.logsLoaderCurrentStep !== "number") {
    app.logsLoaderCurrentStep = 0;
  }
  if (!app.logsLoaderSetup && app.dom.logsLoaderSteps) {
    app.dom.logsLoaderSteps.innerHTML = LOGS_LOADER_STEPS.map(
      ({ label }, index) => `<li data-step="${index}">${escapeHtml(label)}</li>`
    ).join("");
    app.logsLoaderSetup = true;
  }
}

function isLogsPanelVisible(app) {
  const panel = app?.dom?.logsPanel;
  return !!(panel && !panel.hasAttribute("hidden"));
}

function showLogsLoader(app) {
  if (app?.dom?.logsLoadingOverlay) {
    app.dom.logsLoadingOverlay.removeAttribute("hidden");
  }
}

function hideLogsLoader(app) {
  if (app?.dom?.logsLoadingOverlay) {
    app.dom.logsLoadingOverlay.setAttribute("hidden", "");
  }
}

function maybeShowLogsLoader(app) {
  if (!app || app.logsLoaderCompleted) {
    return;
  }
  if (isLogsPanelVisible(app)) {
    showLogsLoader(app);
  }
}

function setLogsLoaderStep(app, stepIndex, { force = false } = {}) {
  if (!app) {
    return;
  }
  ensureLogsLoader(app);
  const steps = LOGS_LOADER_STEPS;
  const normalized = Math.max(0, Math.min(stepIndex, steps.length - 1));
  const current = typeof app.logsLoaderCurrentStep === "number" ? app.logsLoaderCurrentStep : 0;
  if (!force && normalized < current) {
    return;
  }
  app.logsLoaderCurrentStep = normalized;
  const { message } = steps[normalized] || steps[0];
  if (app.dom.logsLoadingText) {
    app.dom.logsLoadingText.textContent = message;
  }
  const list = app.dom.logsLoaderSteps;
  if (list) {
    list.querySelectorAll("li").forEach((item, index) => {
      item.classList.toggle("current", index === normalized);
      item.classList.toggle("done", index < normalized);
    });
  }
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
  hideLogsLoader(app);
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
  ensureLogsLoader(app);
  app.logsLoaded = false;
  app.logsLoaderHasData = false;
  app.logsLoaderMonitorReady = false;
  app.logsLoaderCompleted = false;
  setLogsLoaderStep(app, 0, { force: true });
  hideLogsLoader(app);
}

const LOGS_VIEW_LIMIT = 500;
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
    app.state.allLogs = snapshotToRows(snapshot);
    app.logsStale = false;
    renderLogs(app);
  } catch (error) {
    console.error("ログの取得に失敗しました", error);
    hideLogsLoader(app);
    app.toast?.("ログの取得に失敗: " + (error?.message || "不明なエラー"), "error");
  }
}

/** 持っている最後のログより新しいものだけを取り、一覧の後ろに足します（更新の通知を受けたとき）。 */
export async function fetchNewLogs(app) {
  const current = Array.isArray(app.state.allLogs) ? app.state.allLogs : [];
  const lastTimestamp = current.length ? current[current.length - 1].timestamp || 0 : 0;
  if (!current.length || !lastTimestamp) {
    await fetchLogs(app);
    return;
  }
  try {
    const newQuery = query(ref(database, LOGS_HISTORY_PATH), orderByChild("timestamp"), startAt(lastTimestamp));
    const known = new Set(current.slice(-LOGS_VIEW_LIMIT).map((row) => row.id));
    const added = snapshotToRows(await get(newQuery)).filter((row) => !known.has(row.id));
    app.logsStale = false;
    if (!added.length) return;
    const merged = current.concat(added);
    app.state.allLogs = merged.length > LOGS_FETCH_LIMIT ? merged.slice(-LOGS_FETCH_LIMIT) : merged;
    if (searchQuery(app)) {
      renderLogs(app);
    } else {
      appendLogsToStream(app, added);
    }
  } catch (error) {
    console.error("ログの取得に失敗しました", error);
  }
}

function searchQuery(app) {
  return (app.dom.logSearch?.value || "").trim().toLowerCase();
}

export function renderLogs(app) {
  if (!app.logsLoaderHasData) {
    setLogsLoaderStep(app, 3);
  }
  const rows = applyLogFilters(app, app.state.allLogs || []);
  renderLogsStream(app, rows);
  app.logsLoaderHasData = true;
  completeLogsLoaderIfReady(app);
}

/** 検索欄の入力（打つたびではなく、少し止まってから絞り込む）。 */
export function scheduleRenderLogs(app) {
  if (app.logsSearchTimer) clearTimeout(app.logsSearchTimer);
  app.logsSearchTimer = setTimeout(() => {
    app.logsSearchTimer = null;
    renderLogs(app);
  }, LOGS_SEARCH_DELAY_MS);
}

export function applyLogFilters(app, logs) {
  const text = searchQuery(app);
  if (!text) return logs;
  return logs.filter((row) => (row.searchText ?? "").includes(text));
}

export function renderLogsStream(app, rows) {
  const stream = app.dom.logStream;
  if (!stream) return;
  stream.innerHTML = rows.slice(-LOGS_VIEW_LIMIT).map((row) => row.html).join("");
  if (app.state.autoScrollLogs) {
    stream.scrollTop = stream.scrollHeight;
  }
}

function appendLogsToStream(app, rows) {
  const stream = app.dom.logStream;
  if (!stream) return;
  stream.insertAdjacentHTML("beforeend", rows.map((row) => row.html).join(""));
  while (stream.childElementCount > LOGS_VIEW_LIMIT) {
    stream.firstElementChild.remove();
  }
  if (app.state.autoScrollLogs) {
    stream.scrollTop = stream.scrollHeight;
  }
}

export function applyInitialLogsState(app) {
  let saved = "0";
  try {
    saved = localStorage.getItem(LOGS_STATE_KEY) || "0";
  } catch (error) {
    saved = "0";
  }
  const shouldOpen = saved === "1";
  app.preferredLogsOpen = shouldOpen;
  toggleLogsDrawer(app, shouldOpen, false);
}

export function toggleLogsDrawer(app, force, persist = true) {
  const body = document.body;
  if (!body) return;
  const currentOpen = body.classList.contains("logs-open");
  const nextOpen = typeof force === "boolean" ? force : !currentOpen;
  body.classList.toggle("logs-open", nextOpen);
  body.classList.toggle("logs-collapsed", !nextOpen);
  if (app.dom.logsPanel) {
    if (nextOpen) {
      app.dom.logsPanel.removeAttribute("hidden");
    } else {
      app.dom.logsPanel.setAttribute("hidden", "");
    }
  }
  if (app.dom.logsToggle) {
    app.dom.logsToggle.setAttribute("aria-expanded", String(nextOpen));
    app.dom.logsToggle.setAttribute("aria-label", nextOpen ? "操作ログを閉じる" : "操作ログを開く");
    app.dom.logsToggle.setAttribute("title", nextOpen ? "操作ログを閉じる" : "操作ログを開く");
  }
  if (!nextOpen) {
    hideLogsLoader(app);
  } else if (!app.logsLoaded) {
    maybeShowLogsLoader(app);
  }
  if (persist) {
    try {
      localStorage.setItem(LOGS_STATE_KEY, nextOpen ? "1" : "0");
    } catch (error) {
      console.debug("logs toggle state not persisted", error);
    }
    app.preferredLogsOpen = nextOpen;
  }
  if (nextOpen && (!Array.isArray(app.state.allLogs) || app.state.allLogs.length === 0)) {
    fetchLogs(app).catch((error) => console.error("ログの読み込みに失敗しました", error));
  } else if (nextOpen && app.logsStale) {
    // 閉じている間に届いた更新の分だけ取る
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
