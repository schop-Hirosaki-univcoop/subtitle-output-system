// display-monitor.js: テロップ操作から、ディスプレイ（display.html）を見張ります。
// - ページ（display.html）があるか（開いたときに1回確かめる）
// - 選んでいるイベントのセッションの購読
// - 在席の購読と、古い在席の片付け（30秒ごと）
// 結果は operatorState（displayAsset・displaySession・displaySessions・isDisplaySessionActive・channelAssignment）に入れる。
// バナーと送出の操作は telop-view.js が状態から求める。答えの出し方は src/lib/display-status.js、読み取りは src/services/display-link.js。
import { operatorState } from "./operator-state.js";
import { showToast } from "./toast-state.js";
import { resolveDisplayAssignment } from "../lib/operator-channel.js";
import {
  DISPLAY_ASSET,
  DISPLAY_PRESENCE_STALE_THRESHOLD_MS,
  displayAssetStatusFrom,
  isDisplayAssetMissing,
  collectLiveSessions,
  sessionAssignment,
  displaySessionSignature,
  copyVolatileSessionFields,
  liveDisplaySessions,
  normalizeDisplayPresence,
  hasDisplayConnection
} from "../lib/display-status.js";
import { probeDisplayAsset, watchDisplaySessions, watchDisplayPresence, removeDisplayPresence } from "../services/display-link.js";
import { error as logDisplayLinkError } from "../../scripts/shared/display-link-logger.js";
import { operatorSession } from "./operator-state.js";
import { updateScheduleContext } from "./telop-context.js";
import { evaluateScheduleConflict } from "./display-lock.js";
import { updateRenderAvailability } from "./render-monitor.js";
import { refreshQuestionList } from "./question-list-controller.js";

/** 古い在席を片付け、つながっているかを確かめ直す間隔 */
const CLEANUP_INTERVAL_MS = 30_000;
/** ここまで古い在席は、DB から消す */
const PRESENCE_REMOVE_AFTER_MS = DISPLAY_PRESENCE_STALE_THRESHOLD_MS * 1.5;

const run = {
  assetProbe: null,
  stopSessions: null,
  /** セッションを購読しているイベント */
  sessionEventId: "",
  /** 表示に関わる中身の署名（期限だけが延びた書き込みでは作り直さない） */
  sessionSignature: null,
  stopPresence: null,
  /** @type {ReturnType<typeof normalizeDisplayPresence>} */
  presence: [],
  cleanupTimer: 0
};

/** 選んでいるイベントに、期限内の有効なセッションがあるか */
export function hasActiveDisplaySession(now = Date.now()) {
  return liveDisplaySessions(operatorState.displaySessions, now).length > 0;
}

/** つながっていて、送出の購読も切れていないか */
export function isDisplayOnline() {
  return !!operatorState.isDisplaySessionActive && operatorState.renderChannelOnline !== false;
}

// --- ページがあるか ----------------------------------------------------------

export function probeDisplayPage() {
  if (run.assetProbe) return run.assetProbe;
  operatorState.displayAsset = DISPLAY_ASSET.CHECKING;
  run.assetProbe = probeDisplayAsset()
    .catch(() => null)
    .then((available) => {
      operatorState.displayAsset = displayAssetStatusFrom(available);
      run.assetProbe = null;
      return available;
    });
  return run.assetProbe;
}

// --- セッション --------------------------------------------------------------

/** 選んでいるイベントが変わっていれば、セッションの購読を付け替えます */
export function followDisplayEvent() {
  if ((operatorState.activeEventId || "") !== run.sessionEventId) startDisplaySessions();
}

function stopDisplaySessions() {
  run.stopSessions?.();
  run.stopSessions = null;
  run.sessionSignature = null;
}

/** 選んでいるイベントのセッションの購読を（付け直して）始めます */
export function startDisplaySessions() {
  stopDisplaySessions();
  const eventId = operatorState.activeEventId || "";
  run.sessionEventId = eventId;
  if (!eventId) {
    operatorState.displaySession = null;
    operatorState.displaySessions = [];
    return;
  }
  run.stopSessions = watchDisplaySessions(eventId, applySessions, (error) => logDisplayLinkError("Display session monitor error", error));
}

function applySessions(raw) {
  const { activeSessions, representative } = collectLiveSessions(raw, Date.now());

  // ディスプレイは 20 秒ごとに期限を延ばす。表示に関わる中身が同じなら、期限だけを今のセッションに写し、
  // 一覧・バナー・競合の判定などは作り直さない（displaySession に代入すると質問一覧が読み直す）
  const signature = displaySessionSignature(activeSessions, representative);
  if (signature === run.sessionSignature && operatorState.displaySession && representative) {
    const current = Array.isArray(operatorState.displaySessions) ? operatorState.displaySessions : [];
    activeSessions.forEach(({ uid, session }) => {
      const target = current.find((entry) => String(entry?.uid || "") === String(session?.uid || uid));
      if (target) copyVolatileSessionFields(target, session);
    });
    copyVolatileSessionFields(operatorState.displaySession, representative);
    evaluateConnection();
    return;
  }
  run.sessionSignature = signature;
  operatorState.displaySession = representative;
  operatorState.displaySessions = activeSessions.map(({ session }) => session);
  evaluateConnection();

  // 日程の割り当ては、選んでいるイベントのものだけ
  const eventId = operatorState.activeEventId || "";
  const assignment =
    sessionAssignment(representative) || resolveDisplayAssignment({ state: operatorState, pageContext: operatorSession.pageContext });
  operatorState.channelAssignment = eventId && assignment && String(assignment.eventId || "").trim() === eventId ? assignment : null;

  updateScheduleContext();
  refreshQuestionList();
  evaluateScheduleConflict();
}

// --- 在席 --------------------------------------------------------------------

export function startDisplayPresence() {
  run.stopPresence?.();
  run.stopPresence = watchDisplayPresence(
    (raw) => {
      run.presence = normalizeDisplayPresence(raw);
      cleanup();
    },
    (error) => logDisplayLinkError("Display presence monitor error", error)
  );
  scheduleCleanup();
}

function scheduleCleanup() {
  if (run.cleanupTimer) return;
  run.cleanupTimer = setTimeout(() => {
    run.cleanupTimer = 0;
    cleanup();
  }, CLEANUP_INTERVAL_MS);
}

/** 古い在席を DB から消し、つながっているかを確かめ直します（セッションの期限切れも、ここで気づく） */
function cleanup() {
  const now = Date.now();
  run.presence.forEach((entry) => {
    if (now - (entry.seenAt || 0) > PRESENCE_REMOVE_AFTER_MS) removeDisplayPresence(entry.uid);
  });
  evaluateConnection();
  scheduleCleanup();
}

// --- つながっているか ----------------------------------------------------------

/** セッションと在席から、つながっているかを決め直し、変わったら知らせます */
function evaluateConnection() {
  const connected = hasDisplayConnection({
    sessions: operatorState.displaySessions,
    presence: run.presence,
    activeEventId: operatorState.activeEventId,
    now: Date.now()
  });
  const next = !isDisplayAssetMissing(operatorState.displayAsset) && connected;
  operatorState.isDisplaySessionActive = next;

  if (next && operatorState.renderChannelOnline === false) updateRenderAvailability(null);
  if (operatorState.displaySessionLastActive !== null && operatorState.displaySessionLastActive !== next) {
    showToast(next ? "ディスプレイと接続しました。" : "ディスプレイとの接続を確認できません。", next ? "success" : "error");
  }
  operatorState.displaySessionLastActive = next;
}

/** 購読とタイマーをすべて止めます（ログアウトなど） */
export function stopDisplayMonitor() {
  stopDisplaySessions();
  run.sessionEventId = "";
  run.stopPresence?.();
  run.stopPresence = null;
  clearTimeout(run.cleanupTimer);
  run.cleanupTimer = 0;
  run.presence = [];
}
