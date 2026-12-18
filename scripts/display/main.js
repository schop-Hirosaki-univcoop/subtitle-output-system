// main.js: ディスプレイ（display.html）の処理の入口です。
// 以前は display.html の中に直接書いていたものを、そのまま移しました（分割の途中。docs/local-emulator.md の確認環境で確かめる）。
import { ref, onValue, update, serverTimestamp, get, set, remove, onDisconnect } from "../shared/firebase/sdk-database.js";
import { getAuth, onAuthStateChanged, signInAnonymously, signOut } from "../shared/firebase/sdk-auth.js";
import { getFirebaseApp, getFirebaseDatabase, prepareAuth } from "../shared/firebase/app.js";
import { getRenderStatePath, getNowShowingPath, getSideTelopPath, parseChannelParams } from "../shared/channel-paths.js";
import { selectRubyEntries, renderRubyHtml } from "../shared/ruby-dictionary.js";
import {
  formatScheduleText,
  splitSideTelopLines,
  resolveActiveRightPreset,
  resolveSideTelops,
  updateSideTelopFallback as computeSideTelopFallback
} from "./side-telop.js";
import {
  DICTIONARY_PATH,
  isUsableKey,
  displaySessionPath,
  displayPresencePath,
  questionIntakeEventPath,
  questionIntakeSchedulePath,
  normalQuestionPath,
  pickupQuestionPath
} from "../shared/rtdb-paths.js";
import { info as logDisplayLinkInfo, warn as logDisplayLinkWarn, error as logDisplayLinkError } from "../shared/display-link-logger.js";

const app = getFirebaseApp();
const urlSearchParams = new URL(location.href).searchParams;
// 低負荷モード (?lowgpu=1) を有効化
if (urlSearchParams.get('lowgpu') === '1') {
  document.body.classList.add('low-gpu');
}
const database = getFirebaseDatabase();
const auth = prepareAuth(getAuth(app));

const initialChannel = parseChannelParams(urlSearchParams);
const initialEventId = typeof initialChannel.eventId === 'string' ? initialChannel.eventId.trim() : '';
const initialScheduleId = typeof initialChannel.scheduleId === 'string' ? initialChannel.scheduleId.trim() : '';
const queryEventPinned = initialEventId.length > 0;
const querySchedulePinned = queryEventPinned && initialScheduleId.length > 0;
let channelEventId = queryEventPinned ? initialEventId : '';
let channelScheduleId = querySchedulePinned ? initialScheduleId : '';
// eventIdが必須のため、初期化時は空の参照を設定（setChannelで正しいパスに更新される）
let renderRef = null;
let nowShowingRef = null;
let sideTelopRef = null;
if (channelEventId) {
  try {
    renderRef = ref(database, getRenderStatePath(channelEventId, channelScheduleId));
    nowShowingRef = ref(database, getNowShowingPath(channelEventId, channelScheduleId));
    sideTelopRef = ref(database, getSideTelopPath(channelEventId, channelScheduleId));
  } catch (error) {
    logDisplayLinkError('Failed to initialize render refs', error);
  }
}
// イベントごとのセッションを監視（複数display.htmlの同時表示に対応、uidごとに分ける）
// 複数のdisplay.htmlが同じeventIdで同時に表示できるように、uidごとにセッションパスを分ける
let displaySessionRef = null;
let nowShowingUnsubscribe = null;
let sideTelopUnsubscribe = null;
let scheduleMetadataUnsubscribe = null;
let displayPresenceRef = null;
let displayPresenceUid = '';
let displayPresenceDisconnect = null;

logDisplayLinkInfo('Display initialized', {
  eventId: channelEventId || null,
  scheduleId: channelScheduleId || null,
  queryEventPinned,
  querySchedulePinned
});

refreshSideTelopFallbackFromMeta(channelEventId, channelScheduleId).catch(() => {});

function formatScheduleDateForLog(assignment, scheduleId) {
  if (!assignment) {
    return "(未設定)";
  }
  let startAt = "";
  if (assignment.startAt) {
    startAt = String(assignment.startAt).trim();
  }
  if (startAt) {
    try {
      const date = new Date(startAt);
      if (!isNaN(date.getTime())) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}.${month}/${day}`;
      }
    } catch (e) {
      // 日付パースに失敗した場合はscheduleLabelを使用
    }
  }
  const scheduleLabel = String(assignment.scheduleLabel || "").trim();
  return scheduleLabel || "(未設定)";
}

function setChannel(eventId, scheduleId) {
  const normalizedEvent = typeof eventId === 'string' ? eventId.trim() : '';
  const normalizedSchedule = typeof scheduleId === 'string' ? scheduleId.trim() : '';
  if (normalizedEvent === channelEventId && normalizedSchedule === channelScheduleId) {
    return;
  }
  channelEventId = normalizedEvent;
  channelScheduleId = normalizedSchedule;
  logDisplayLinkInfo('Display channel updated', {
    eventId: channelEventId || null,
    scheduleId: channelScheduleId || null
  });
  // eventIdとscheduleIdが必須のため、どちらかが空の場合はエラーを投げる
  if (!channelEventId) {
    logDisplayLinkError('Display channel update failed: eventId is required');
    return;
  }
  // データベースのキーに使えない文字（. # $ [ ] /）を含む ID では、別の場所を読み書きしてしまうため表示しない
  if (!isUsableKey(channelEventId) || (channelScheduleId && !isUsableKey(channelScheduleId))) {
    logDisplayLinkError('Display channel update failed: invalid eventId or scheduleId');
    return;
  }
  renderRef = ref(database, getRenderStatePath(channelEventId, channelScheduleId));
  nowShowingRef = ref(database, getNowShowingPath(channelEventId, channelScheduleId));
  sideTelopRef = ref(database, getSideTelopPath(channelEventId, channelScheduleId));
  // 複数のdisplay.htmlが同じeventIdで同時に表示できるように、uidごとにセッションパスを分ける
  // セッションパスはbeginDisplaySession後に設定されるため、ここでは更新しない
  if (auth.currentUser && auth.currentUser.uid) {
    displaySessionRef = ref(database, displaySessionPath(channelEventId, auth.currentUser.uid));
    subscribeDisplaySession();
  }
  subscribeNowShowing();
  subscribeSideTelops();
  subscribeScheduleMetadata();
  syncDisplayPresence('channel-change').catch(() => {});
  refreshSideTelopFallbackFromMeta(channelEventId, channelScheduleId).catch(() => {});
}

function applyChannelFromSession(session) {
  if (!session || typeof session !== 'object') {
    return;
  }
  const assignment = session.assignment && typeof session.assignment === 'object' ? session.assignment : null;
  const assignedEventRaw = typeof session.eventId === 'string' ? session.eventId.trim() : '';
  const assignedScheduleRaw = typeof session.scheduleId === 'string' ? session.scheduleId.trim() : '';
  const assignmentEvent = assignment && typeof assignment.eventId === 'string' ? assignment.eventId.trim() : '';
  const assignmentSchedule = assignment && typeof assignment.scheduleId === 'string'
    ? assignment.scheduleId.trim()
    : '';
  const assignedEvent = assignedEventRaw || assignmentEvent;
  const assignedSchedule = assignedScheduleRaw || assignmentSchedule;

  logDisplayLinkInfo('Evaluating display assignment', {
    sessionEvent: assignedEventRaw || null,
    sessionSchedule: assignedScheduleRaw || null,
    assignmentEvent: assignmentEvent || null,
    assignmentSchedule: assignmentSchedule || null,
    queryEventPinned,
    querySchedulePinned
  });

  // ログ出力: ディスプレイの日程情報
  if (assignment && assignment.eventId) {
    const formattedDate = formatScheduleDateForLog(assignment, assignedSchedule);
    if (typeof console !== "undefined" && typeof console.log === "function") {
      console.log(`[Display] ディスプレイの日程は${formattedDate}です (applyChannelFromSession)`, {
        eventId: assignment.eventId,
        scheduleId: assignedSchedule,
        scheduleLabel: assignment.scheduleLabel,
        formattedDate
      });
    }
  } else {
    if (typeof console !== "undefined" && typeof console.log === "function") {
      console.log("[Display] ディスプレイの日程は(未設定)です (applyChannelFromSession)", {
        hasAssignment: !!assignment,
        eventId: assignment?.eventId || null
      });
    }
  }

  if (!queryEventPinned) {
    if (assignedEvent) {
      const nextSchedule = querySchedulePinned ? channelScheduleId : assignedSchedule;
      setChannel(assignedEvent, nextSchedule);
    }
    return;
  }

  if (!assignedEvent || assignedEvent !== channelEventId) {
    return;
  }

  if (!querySchedulePinned) {
    setChannel(channelEventId, assignedSchedule);
  }
}

let displaySessionUnsubscribe = null;

function handleDisplaySessionSnapshot(snapshot) {
  const sessionValue = snapshot && typeof snapshot.val === 'function' ? snapshot.val() : null;
  if (!sessionValue || typeof sessionValue !== 'object') {
    return;
  }
  logDisplayLinkInfo('Display session snapshot received', {
    sessionId: typeof sessionValue.sessionId === 'string' ? sessionValue.sessionId : null,
    status: typeof sessionValue.status === 'string' ? sessionValue.status : null,
    expiresAt: typeof sessionValue.expiresAt !== 'undefined' ? sessionValue.expiresAt : null,
    eventId: typeof sessionValue.eventId === 'string' ? sessionValue.eventId : null,
    scheduleId: typeof sessionValue.scheduleId === 'string' ? sessionValue.scheduleId : null
  });
  const currentUser = auth.currentUser || null;
  const currentUid = typeof currentUser?.uid === 'string' ? currentUser.uid.trim() : '';
  const sessionUid = typeof sessionValue.uid === 'string' ? sessionValue.uid.trim() : '';
  if (currentUid && sessionUid && currentUid !== sessionUid) {
    return;
  }
  const assignment = sessionValue.assignment && typeof sessionValue.assignment === 'object'
    ? sessionValue.assignment
    : null;
  const assignmentEvent = typeof assignment?.eventId === 'string' ? assignment.eventId.trim() : '';
  const assignmentSchedule = typeof assignment?.scheduleId === 'string' ? assignment.scheduleId.trim() : '';
  const mergedEvent = typeof sessionValue.eventId === 'string' && sessionValue.eventId.trim()
    ? sessionValue.eventId.trim()
    : assignmentEvent;
  const mergedSchedule = typeof sessionValue.scheduleId === 'string' && sessionValue.scheduleId.trim()
    ? sessionValue.scheduleId.trim()
    : assignmentSchedule;
  sessionInfo = {
    ...(sessionInfo || {}),
    ...sessionValue,
    assignment,
    eventId: mergedEvent,
    scheduleId: mergedSchedule
  };

  // ログ出力: ディスプレイの日程情報
  if (assignment && assignment.eventId) {
    const formattedDate = formatScheduleDateForLog(assignment, assignmentSchedule);
    if (typeof console !== "undefined" && typeof console.log === "function") {
      console.log(`[Display] ディスプレイの日程は${formattedDate}です (session snapshot)`, {
        eventId: assignment.eventId,
        scheduleId: assignmentSchedule,
        scheduleLabel: assignment.scheduleLabel,
        formattedDate
      });
    }
  } else {
    if (typeof console !== "undefined" && typeof console.log === "function") {
      console.log("[Display] ディスプレイの日程は(未設定)です (session snapshot)", {
        hasAssignment: !!assignment,
        eventId: assignment?.eventId || null
      });
    }
  }

  applyChannelFromSession(sessionInfo);
  // セッション情報が更新されたら、presenceも更新してoperator側が検知できるようにする
  // presenceエントリのeventIdは常にchannelEventId（クエリパラメータから）を使用
  // （display.htmlのeventIdは固定であり、変更されると放送事故の危険があるため）
  syncDisplayPresence('session-snapshot').catch(() => {});
}

function subscribeDisplaySession() {
  if (typeof displaySessionUnsubscribe === 'function') {
    displaySessionUnsubscribe();
  }
  if (!displaySessionRef) {
    logDisplayLinkWarn('Cannot subscribe display session: displaySessionRef is null');
    return;
  }
  logDisplayLinkInfo('Subscribing display session stream', {
    path: displaySessionRef.toString?.() || 'unknown'
  });
  displaySessionUnsubscribe = onValue(displaySessionRef, handleDisplaySessionSnapshot);
}

const ID_TOKEN_REFRESH_THRESHOLD_MS = 2 * 60 * 1000;

function getDisplayPresenceEntryRef(uid) {
  const normalized = typeof uid === 'string' ? uid.trim() : '';
  if (!normalized) {
    return null;
  }
  if (displayPresenceRef && displayPresenceUid === normalized) {
    return displayPresenceRef;
  }
  displayPresenceUid = normalized;
  displayPresenceRef = ref(database, displayPresencePath(normalized));
  return displayPresenceRef;
}

function releaseDisplayPresence() {
  const entryRef = displayPresenceRef;
  const uid = displayPresenceUid;
  const disconnectHandle = displayPresenceDisconnect;
  displayPresenceRef = null;
  displayPresenceUid = '';
  displayPresenceDisconnect = null;
  if (!entryRef || !uid) {
    if (disconnectHandle) {
      disconnectHandle.cancel().catch(() => {});
    }
    return;
  }
  const finalize = () => {
    if (disconnectHandle) {
      disconnectHandle.cancel().catch(() => {});
    }
  };
  remove(entryRef).then(finalize, finalize);
}

function registerDisplayPresenceDisconnect(entryRef) {
  if (!entryRef || displayPresenceDisconnect) {
    return;
  }
  try {
    const handle = onDisconnect(entryRef);
    displayPresenceDisconnect = handle;
    handle.remove().catch(() => {});
  } catch (err) {
    logDisplayLinkWarn('Failed to register display presence disconnect', err);
  }
}

async function syncDisplayPresence(reason = 'heartbeat') {
  const user = auth.currentUser;
  if (!user || !user.uid) {
    return;
  }
  if (!sessionInfo || !sessionInfo.sessionId) {
    return;
  }
  const entryRef = getDisplayPresenceEntryRef(user.uid);
  if (!entryRef) {
    return;
  }
  try {
    const tokenManager = user.stsTokenManager || {};
    const expiresRaw = tokenManager.expirationTime;
    const expiresAt = typeof expiresRaw === 'number'
      ? expiresRaw
      : typeof expiresRaw === 'string'
        ? Number(expiresRaw)
        : 0;
    const now = Date.now();
    const shouldForceRefresh =
      !latestIdToken || !expiresAt || expiresAt - now <= ID_TOKEN_REFRESH_THRESHOLD_MS;
    const idToken = await user.getIdToken(shouldForceRefresh);
    latestIdToken = idToken;
  } catch (err) {
    logDisplayLinkWarn('Failed to refresh idToken for presence sync', err);
  }
  const assignment = sessionInfo.assignment && typeof sessionInfo.assignment === 'object' ? sessionInfo.assignment : null;
  const payload = {
    uid: user.uid,
    sessionId: sessionInfo.sessionId,
    status: sessionActive ? 'active' : 'pending',
    reason: typeof reason === 'string' ? reason : 'heartbeat',
    updatedBy: 'display',
    version: 'v2',
    clientTimestamp: Date.now(),
    lastSeenAt: serverTimestamp()
  };

  const assignString = (value, key) => {
    if (typeof value !== 'string') {
      return;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    payload[key] = trimmed;
  };

  // operator側が正しくpresenceエントリを検出できるよう、eventIdを設定
  // display.htmlのeventIdはクエリパラメータで固定されているため、channelEventIdを使用
  // （複数オペレーターが異なるイベントを同時操作する場合、display.htmlのeventIdが変わると放送事故になる）
  assignString(channelEventId, 'eventId');
  assignString(sessionInfo.scheduleId, 'scheduleId');
  assignString(assignment?.eventId, 'assignmentEventId');
  assignString(assignment?.scheduleId, 'assignmentScheduleId');
  assignString(channelEventId, 'channelEventId');
  assignString(channelScheduleId, 'channelScheduleId');
  try {
    await set(entryRef, payload);
    registerDisplayPresenceDisconnect(entryRef);
    setSessionActive(true);
  } catch (err) {
    logDisplayLinkWarn('Display presence sync failed', err);
  }
}

// GAS_API_URLとcallGasは削除（GASを使わずにFirebase直接書き込みを使用）

const HEARTBEAT_INTERVAL_MS = 20000;
const SESSION_RETRY_DELAY_MS = 8000;

let sessionInfo = null;
let sessionActive = false;
let reportSuppressedLogged = false;
let pendingRenderUpdate = null;
let pendingFlushTimer = null;
let sessionRetryTimer = null;
let heartbeatTimer = null;
let latestIdToken = null;
let beginInFlight = null;

function clearPendingFlushTimer() {
  if (pendingFlushTimer) {
    clearTimeout(pendingFlushTimer);
    pendingFlushTimer = null;
  }
}

function clearSessionRetryTimer() {
  if (sessionRetryTimer) {
    clearTimeout(sessionRetryTimer);
    sessionRetryTimer = null;
  }
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function startHeartbeat(reason = 'session-start') {
  stopHeartbeat();
  heartbeatDisplaySession(reason).catch(err => {
    logDisplayLinkWarn('Display presence bootstrap failed', err);
  });
  heartbeatTimer = setInterval(() => {
    heartbeatDisplaySession('interval').catch(err => {
      logDisplayLinkWarn('Display presence heartbeat failed', err);
    });
  }, HEARTBEAT_INTERVAL_MS);
}

function scheduleSessionRetry(delayMs = SESSION_RETRY_DELAY_MS) {
  if (sessionRetryTimer) return;
  sessionRetryTimer = setTimeout(() => {
    sessionRetryTimer = null;
    if (!auth.currentUser) return;
    beginDisplaySession().catch(err => {
      logDisplayLinkError('Display session restart failed', err);
      scheduleSessionRetry(Math.min(delayMs * 1.5, 30000));
    });
  }, delayMs);
}

// render_state を更新できるよう、セッション待ちの間は一定間隔で再送をリトライ
function schedulePendingFlush(delayMs = 5000) {
  if (pendingFlushTimer) return;
  pendingFlushTimer = setTimeout(() => {
    pendingFlushTimer = null;
    if (!pendingRenderUpdate) return;
    if (!sessionActive) {
      scheduleSessionRetry();
      return;
    }
    logDisplayLinkInfo('Retrying deferred render_state update after session resume.');
    flushPendingRender('retry');
  }, delayMs);
}

function cloneInfo(info) {
  if (!info) return {};
  try {
    return JSON.parse(JSON.stringify(info));
  } catch (_) {
    return { ...info };
  }
}

function resetSessionState() {
  sessionInfo = null;
  sessionActive = false;
  reportSuppressedLogged = false;
  pendingRenderUpdate = null;
  clearPendingFlushTimer();
  clearSessionRetryTimer();
  stopHeartbeat();
  releaseDisplayPresence();
  latestIdToken = null;
  beginInFlight = null;
}

// callGas関数は削除（GASを使わずにFirebase直接書き込みを使用）

function setSessionActive(active) {
  sessionActive = active === true;
  if (sessionActive) {
    reportSuppressedLogged = false;
    flushPendingRender('session ready');
  }
}

async function beginDisplaySession() {
  if (beginInFlight) return beginInFlight;
  const user = auth.currentUser;
  if (!user) return;
  // eventIdが必須のため、空の場合はセッションを作成できない
  if (!channelEventId) {
    logDisplayLinkError('Display session: eventId is required', {
      uid: user.uid
    });
    // eventIdがない場合はpresenceのみで動作
    setSessionActive(false);
    return Promise.resolve(null);
  }
  beginInFlight = (async () => {
    clearSessionRetryTimer();
    try {
      // GASを使わずにFirebase直接書き込みでセッションを作成
      const sessionId = crypto.randomUUID();
      const now = Date.now();
      const expiresAt = now + (60 * 1000); // 60秒TTL（DISPLAY_SESSION_TTL_MS相当）

      // 既存のセッションを確認（期限切れの場合はクリーンアップ）
      displaySessionRef = ref(database, displaySessionPath(channelEventId, user.uid));

      try {
        const currentSnapshot = await get(displaySessionRef);
        const current = currentSnapshot.exists() ? currentSnapshot.val() : null;
        if (current && typeof current === 'object') {
          const currentExpires = Number(current.expiresAt || 0);
          if (currentExpires && currentExpires <= now) {
            // 期限切れセッションをクリーンアップ
            await remove(displaySessionRef);
          }
        }
      } catch (err) {
        // 既存セッションの確認に失敗しても続行
        logDisplayLinkWarn('Failed to check existing session', err);
      }

      // 新しいセッションを作成
      const session = {
        uid: user.uid,
        sessionId,
        status: 'active',
        startedAt: now,
        lastSeenAt: now,
        expiresAt,
        grantedBy: 'client',
        eventId: channelEventId,
        scheduleId: channelScheduleId || null
      };

      // Firebaseに直接書き込み（イベントごとのセッションパスのみ使用）
      await set(displaySessionRef, session);

      sessionInfo = session;

      // セッション確立後、uidごとのセッションパスを設定して監視を開始
      subscribeDisplaySession();
      applyChannelFromSession(sessionInfo);
      logDisplayLinkInfo('Display session established', {
        uid: user.uid,
        sessionId: sessionInfo.sessionId
      });
      setSessionActive(true);
      startHeartbeat();
      return sessionInfo;
    } catch (err) {
      setSessionActive(false);
      scheduleSessionRetry();
      throw err;
    } finally {
      beginInFlight = null;
    }
  })();
  return beginInFlight;
}

async function heartbeatDisplaySession(reason = 'heartbeat') {
  if (!sessionInfo || !sessionInfo.sessionId) {
    await beginDisplaySession();
    return;
  }
  try {
    // presenceとセッションのTTLを更新
    const user = auth.currentUser;
    if (!user || !user.uid || !channelEventId) {
      await syncDisplayPresence(reason);
      return;
    }

    const now = Date.now();
    const expiresAt = now + (60 * 1000); // 60秒TTL

    // セッションのTTLを更新
    const sessionRef = ref(database, displaySessionPath(channelEventId, user.uid));

    const sessionUpdate = {
      lastSeenAt: now,
      expiresAt,
      status: 'active',
      eventId: channelEventId,
      scheduleId: channelScheduleId || null
    };

    await update(sessionRef, sessionUpdate);

    // sessionInfoも更新
    sessionInfo = { ...sessionInfo, ...sessionUpdate };

    // presenceも更新
    await syncDisplayPresence(reason);
  } catch (err) {
    logDisplayLinkWarn('Display presence heartbeat error', err);
  }
}

async function endDisplaySession(reason) {
  if (!sessionInfo || !sessionInfo.sessionId) return;
  const user = auth.currentUser;
  if (!user || !user.uid) {
    releaseDisplayPresence();
    return;
  }
  // クエリパラメータにeventIdがない場合は、presenceのみをクリア
  if (!channelEventId) {
    releaseDisplayPresence();
    return;
  }
  try {
    // GASを使わずにFirebase直接書き込みでセッションを終了
    const now = Date.now();
    const sessionRef = ref(database, displaySessionPath(channelEventId, user.uid));

    // セッションが存在することを確認してから終了処理
    try {
      const currentSnapshot = await get(sessionRef);
      const current = currentSnapshot.exists() ? currentSnapshot.val() : null;
      if (current && typeof current === 'object' && current.sessionId === sessionInfo.sessionId) {
        const sessionEnd = {
          status: 'ended',
          endedAt: now,
          expiresAt: now,
          lastSeenAt: now,
          endedReason: reason || null
        };

        // イベントごとのセッションを削除
        await remove(sessionRef);
      }
    } catch (err) {
      logDisplayLinkWarn('Failed to end display session in Firebase', err);
    }
  } catch (err) {
    logDisplayLinkWarn('Failed to end display session', err);
  } finally {
    releaseDisplayPresence();
  }
}

function sendSessionEndBeacon(reason) {
  // GASを使わないため、sendBeaconは不要
  // セッション終了処理はreleaseDisplayPresence()で行う
  // この関数は後方互換性のため残すが、何もしない
  return false;
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    resetSessionState();
    signInAnonymously(auth).catch(err => {
      logDisplayLinkError('Anonymous sign-in failed', err);
    });
    return;
  }

  if (!user.isAnonymous) {
    logDisplayLinkWarn('Non-anonymous user detected on display; re-authenticating anonymously.');
    resetSessionState();
    try {
      await signOut(auth);
    } catch (err) {
      logDisplayLinkError('Failed to sign out non-anonymous user', err);
    }
    return;
  }

  beginDisplaySession().catch(err => {
    logDisplayLinkError('Failed to establish display session', err);
  });
});

window.addEventListener('pagehide', () => {
  sendSessionEndBeacon('pagehide');
  stopHeartbeat();
  releaseDisplayPresence();
});

window.addEventListener('beforeunload', () => {
  sendSessionEndBeacon('beforeunload');
  stopHeartbeat();
  releaseDisplayPresence();
});

window.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    sendSessionEndBeacon('hidden');
  }
});

subscribeNowShowing();
subscribeSideTelops();
subscribeScheduleMetadata();
// subscribeDisplaySession()はbeginDisplaySession()後に呼ばれる（uidが確定してから）

function flushPendingRender(reason) {
  if (!pendingRenderUpdate) return;
  if (!sessionActive) {
    scheduleSessionRetry();
    return;
  }
  const pending = pendingRenderUpdate;
  if (reason === 'retry') {
    logDisplayLinkInfo('Flushing deferred render_state update (scheduled retry).');
  } else if (reason) {
    logDisplayLinkInfo(`Flushing deferred render_state update (${reason}).`);
  } else {
    logDisplayLinkInfo('Flushing deferred render_state update.');
  }
  pendingRenderUpdate = null;
  writeRenderState(pending.phase, pending.info, { force: true });
}

function writeRenderState(phase, info = {}, { force = false } = {}) {
  if (!force && !sessionActive) {
    pendingRenderUpdate = { phase, info: cloneInfo(info) };
    if (!reportSuppressedLogged) {
      logDisplayLinkInfo('render_state update deferred until display session is active.');
      reportSuppressedLogged = true;
    }
    schedulePendingFlush(2000);
    beginDisplaySession().catch(() => {});
    return Promise.resolve();
  }

  const payload = {
    phase,
    updatedAt: serverTimestamp(),
    ...info
  };

  return update(renderRef, payload).then(() => {
    pendingRenderUpdate = null;
    clearPendingFlushTimer();
    reportSuppressedLogged = false;
    setSessionActive(true);
  }).catch(err => {
    if (err && err.code === 'PERMISSION_DENIED') {
      pendingRenderUpdate = { phase, info: cloneInfo(info) };
      setSessionActive(false);
      logDisplayLinkWarn('render_state update denied; retrying after session renewal.', err);
      schedulePendingFlush();
      scheduleSessionRetry();
      return;
    }
    logDisplayLinkError('render_state update failed', err);
  });
}

// ★ 状態レポート（display → Firebase）
function reportRender(phase, info = {}) {
  return writeRenderState(phase, info);
}

const radioNameEl = document.getElementById('radio-name');
const questionEl = document.getElementById('question');
const genrePanelEl = document.getElementById('genre-panel');
const genreValueEl = document.getElementById('genre-label');
const telopCanvas = document.getElementById('telop-canvas');

const sideTelopLeftEl = document.getElementById('side-telop-left');
const sideTelopRightEl = document.getElementById('side-telop-right');
const sideTelopLeftBodyEl = sideTelopLeftEl?.querySelector('.side-telop__body');
const sideTelopRightBodyEl = sideTelopRightEl?.querySelector('.side-telop__body');

const urlSideLeft = (urlSearchParams.get('sideLeft') ?? urlSearchParams.get('sideL') ?? '').trim();
const urlSideRight = (urlSearchParams.get('sideRight') ?? urlSearchParams.get('sideR') ?? '').trim();
const defaultEventName = (urlSearchParams.get('eventName') ?? urlSearchParams.get('eventLabel') ?? '').trim();
const defaultScheduleLabel = (urlSearchParams.get('scheduleLabel') ?? '').trim();
const defaultScheduleDate = (urlSearchParams.get('scheduleDate') ?? urlSearchParams.get('date') ?? '').trim();
const defaultScheduleTime = (urlSearchParams.get('scheduleTime') ?? urlSearchParams.get('time') ?? '').trim();
const defaultScheduleText = defaultScheduleLabel
  || [defaultScheduleDate, defaultScheduleTime].filter(Boolean).join(' ');
const inferredSideLeft = [defaultEventName, defaultScheduleText]
  .filter(Boolean)
  .join('\n');

const sideTelopDefaults = {
  left: urlSideLeft || inferredSideLeft,
  right: urlSideRight || 'まずは自己紹介です…'
};
const sideTelopState = {
  fallback: sideTelopDefaults,
  active: { ...sideTelopDefaults }
};
let sideTelopMetaToken = 0;

function ensureString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

const telopWrap = document.querySelector('#telop-canvas .telop-wrap');
const telopBox  = document.querySelector('#telop-canvas .telop-box');
const nameTagEl = document.getElementById('name-tag');

// 初期状態は非表示に（データ到着まで）
telopCanvas.classList.add('hidden');

// 表示/非表示の制御ヘルパ
// ★ レース対策トークン
let __updateToken = 0;
let __currentToken = 0;

function buildNowShowingPayload(source = {}) {
  // 完全正規化: uidのみ保存（name, question, genre, participantId, pickup, sideTelopLeft, sideTelopRightは削除）
  // sideTelopLeft/Rightはrender/events/{eventId}/{scheduleId}/sideTelopsから取得可能
  const payload = {};
  if (source?.uid) {
    payload.uid = String(source.uid).trim();
  }
  // 既存データとの互換性のため、uidがない場合は空文字を設定
  if (!payload.uid) {
    payload.uid = '';
  }
  return payload;
}

async function showTelop(next){
  const token = (++__updateToken || 1);
  __currentToken = token;
  const showingPayload = buildNowShowingPayload(next);
  reportRender('showing', { nowShowing: showingPayload });
  try{
    if (__currentToken !== token) return;
    await flipResize(next);
    if (__currentToken !== token) return;
    const visiblePayload = buildNowShowingPayload(next);
    await reportRender('visible', { nowShowing: visiblePayload });
  } catch(e){
    logDisplayLinkError('Failed to show telop', e);
    await reportRender('error', { error: String(e && e.message || e) });
    // ★ 自動復帰：5秒後に hidden へ
    setTimeout(async () => {
      if (__currentToken === token) {
        try { await reportRender('hidden'); } catch(_) {}
      }
    }, 5000);
    return;
  }
  // 念のため：テキストは必ず可視状態に戻し、高さロックも解除してから入場
  ensureTextVisible();
  telopWrap.style.transform = '';
  telopWrap.style.transition = '';
  telopCanvas.classList.remove('hidden','hide');
  void telopCanvas.offsetWidth;            // アニメ再起動
  telopCanvas.classList.add('show');
}
async function hideTelop(){
  const token = (++__updateToken || 1);
  __currentToken = token;
  reportRender('hiding');
  try{
    if (__currentToken !== token) return;
    await buildOut();
    if (__currentToken !== token) return;
    // ビルドアウト完了時：中身もクリアしたいので nowShowing を null に
    await reportRender('hidden', { nowShowing: null });
  } catch(e){
    logDisplayLinkError('Failed to hide telop', e);
    await reportRender('error', { error: String(e && e.message || e) });
    setTimeout(async () => {
      if (__currentToken === token) {
        try { await reportRender('hidden'); } catch(_) {}
      }
    }, 5000);
  }
}
// 入退場アニメ終了時の後始末
let pendingClear = false;
telopWrap?.addEventListener('animationend', (e)=>{
  if (e.animationName === 'telopIn'){
    // 入場アニメの transform をクリア（以降の FLIP と競合させない）
    telopCanvas.classList.remove('show');
  }
  if (e.animationName === 'telopOut'){
    telopCanvas.classList.add('hidden');
    telopCanvas.classList.remove('hide');
    if (pendingClear){
      radioNameEl.textContent = '';
      genreValueEl.textContent = '';
      genrePanelEl.classList.add('is-empty');
      questionEl.innerHTML = '';
      radioNameEl.classList.remove('no-label');
      prevName = ''; prevQuestion = ''; prevGenre = '';
      pendingClear = false;
    }
  }
});

// アニメの取りこぼし防止（animationend が飛ばなくても確実に進む）
function fadeOut(el){
  el.classList.remove('text-swap-in','text-swap-out');
  void el.offsetWidth; el.classList.add('text-swap-out');
  return new Promise((resolve)=>{
    const done = ()=> resolve();
    el.addEventListener('animationend', done, { once:true });
    setTimeout(done, 280); // フォールバック
  });
}
function fadeIn(el){
  el.classList.remove('text-swap-out');
  void el.offsetWidth; el.classList.add('text-swap-in');
  const cleanup = ()=> el.classList.remove('text-swap-in');
  el.addEventListener('animationend', cleanup, { once:true });
  setTimeout(cleanup, 320); // フォールバック
}

// 念のため：強制的に可視へ戻すユーティリティ
function ensureTextVisible(){
  [radioNameEl, genrePanelEl, questionEl].forEach(el=>{
    el.classList.remove('text-swap-out','text-swap-in');
    el.style.opacity = ''; // カスタムで触っていればリセット
  });
}

// ★ 退場アニメ（.hide を付けて telopOut の終了を待つ）
function buildOut(){
  return new Promise((resolve)=>{
    // すでに hidden なら何もしない
    if (telopCanvas.classList.contains('hidden')) { resolve(); return; }
    // 入場状態を外し、退場を開始
    telopCanvas.classList.remove('show');
    void telopCanvas.offsetWidth; // reflow でアニメ再始動を安定化
    telopCanvas.classList.add('hide');

    let settled = false;
    const onEnd = (e)=>{
      if (e.animationName !== 'telopOut') return;
      telopWrap.removeEventListener('animationend', onEnd);
      settled = true;
      resolve();
    };
    telopWrap.addEventListener('animationend', onEnd);
    // フォールバック（アニメイベント取りこぼし対策）
    setTimeout(()=>{
      if (!settled){
        telopWrap.removeEventListener('animationend', onEnd);
        resolve();
      }
    }, 450);
  });
}

/* ===== FLIP（scaleY）で“現在→目標”にだけ補間：超なめらか ===== */
function applyTexts(next){
  // ラベル制御 → テキストの順で（疑似要素の有無が高さに効くため）
  radioNameEl.classList.toggle('no-label', next.noLabel);
  radioNameEl.textContent = next.name || '';
  const genreText = (next.genre || '').trim();
  genreValueEl.textContent = genreText;
  genrePanelEl.classList.toggle('is-empty', !genreText);
  questionEl.innerHTML    = applyRuby(next.question || '');
}
async function fontsReady(){
  if (!document.fonts) return;
  if (document.fonts.status === 'loaded') return;
  await Promise.race([
    document.fonts.ready.catch(()=>{}),
    new Promise(res=>setTimeout(res,1500))
  ]);
}
// FLIP：ラッパ（タブ＋本文）を scaleY、タブを scaleX で滑らかに補間
function flipResize(next){
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const firstH = telopWrap.offsetHeight | 0;   // いまの見た目高さ（タブ含む）
  const firstW = nameTagEl.offsetWidth | 0;    // いまのタブ幅
  applyTexts(next);                             // ← 先に最終内容へ（レイアウト確定）
  void telopWrap.offsetHeight;                 // reflow
  const lastH  = telopWrap.offsetHeight | 0;   // 最終高さ
  const lastW  = nameTagEl.offsetWidth | 0;    // 最終タブ幅

  const doH = (!!firstH && !!lastH && Math.abs(lastH - firstH) >= 2);
  const doW = (!!firstW && !!lastW && Math.abs(lastW - firstW) >= 2);
  if (reduce || (!doH && !doW)) return Promise.resolve();

  if (doH){
    telopWrap.style.transition = 'none';
    telopWrap.style.transform  = `scaleY(${firstH / lastH})`;
  }
  if (doW){
    nameTagEl.style.transition = 'none';
    nameTagEl.style.transform  = `scaleX(${firstW / lastW})`;
  }
  // transform を同フレーム適用（チラつき防止）
  void getComputedStyle(telopWrap).transform;
  void getComputedStyle(nameTagEl).transform;

  return new Promise(resolve=>{
    requestAnimationFrame(()=>{
      requestAnimationFrame(()=>{
        const tr = `transform var(--dur-flip) var(--ease-flip)`;
        let pending = 0;
        const cleanup = ()=>{
          if (doH){ telopWrap.style.transition=''; telopWrap.style.transform=''; }
          if (doW){ nameTagEl.style.transition=''; nameTagEl.style.transform=''; }
          resolve();
        };
        const done = ()=>{ if(--pending<=0) cleanup(); };
        if (doH){
          pending++;
          telopWrap.style.transition = tr;
          telopWrap.style.transform  = 'scaleY(1)';
          telopWrap.addEventListener('transitionend', done, {once:true});
        }
        if (doW){
          pending++;
          nameTagEl.style.transition = tr;
          nameTagEl.style.transform  = 'scaleX(1)';
          nameTagEl.addEventListener('transitionend', done, {once:true});
        }
        setTimeout(cleanup, 450); // フォールバック
      });
    });
  });
}

let prevName = '', prevQuestion = '', prevGenre = '';
// 連続更新の競合防止用トークン
let updateToken = 0;

// ルビの付け方はオペレーター画面のプレビューと同じ（scripts/shared/ruby-dictionary.js）
let dictionary = [];
onValue(ref(database, DICTIONARY_PATH), snap => { dictionary = selectRubyEntries(snap.val()); });

function applyRuby(text) {
  return renderRubyHtml(text, dictionary);
}

function setSideTelop(el, bodyEl, text){
  const { primary, secondary } = splitSideTelopLines(text);
  const primaryEl = bodyEl?.querySelector('.side-telop__line--primary');
  const secondaryEl = bodyEl?.querySelector('.side-telop__line--secondary');
  if (primaryEl) primaryEl.textContent = primary;
  if (secondaryEl) secondaryEl.textContent = secondary;
  if (el) el.classList.toggle('is-empty', !(primary || secondary));
}

function updateSideTelopFallback(next = {}) {
  const { fallback, payload } = computeSideTelopFallback(sideTelopState, next);
  sideTelopState.fallback = fallback;
  if (Object.keys(payload).length > 0) {
    applySideTelops(payload);
  }
}

function applySideTelops(payload = {}) {
  const next = resolveSideTelops(payload, sideTelopState.fallback);
  sideTelopState.active = next;
  setSideTelop(sideTelopLeftEl, sideTelopLeftBodyEl, next.left);
  setSideTelop(sideTelopRightEl, sideTelopRightBodyEl, next.right);
}

function handleSideTelopPresetSnapshot(snapshot) {
  const presets = typeof snapshot?.val === 'function' ? snapshot.val() : null;
  updateSideTelopFallback({ right: resolveActiveRightPreset(presets, sideTelopDefaults.right) });
}

async function refreshSideTelopFallbackFromMeta(eventId, scheduleId) {
  const normalizedEvent = ensureString(eventId);
  if (!normalizedEvent) {
    return;
  }
  const token = ++sideTelopMetaToken;
  try {
    const [eventSnap, scheduleSnap] = await Promise.all([
      get(ref(database, questionIntakeEventPath(normalizedEvent))),
      scheduleId ? get(ref(database, questionIntakeSchedulePath(normalizedEvent, scheduleId))) : Promise.resolve(null)
    ]);
    if (token !== sideTelopMetaToken) return;
    if (!eventSnap?.exists()) return;
    const eventData = eventSnap.val() || {};
    const eventName = ensureString(eventData.name);
    const schedule = scheduleSnap && typeof scheduleSnap.val === 'function' && scheduleSnap.exists()
      ? scheduleSnap.val() || {}
      : {};
    const scheduleText = formatScheduleText(schedule);
    const nextLeft = eventName && scheduleText ? `${eventName}\n${scheduleText}` : '';
    updateSideTelopFallback({ left: urlSideLeft || nextLeft });
  } catch (err) {
    logDisplayLinkWarn('Failed to fetch event metadata for side telops', err);
  }
}

applySideTelops();

async function handleNowShowingSnapshot(snapshot) {
  const telopData  = snapshot.val() || null;
  // 完全正規化: uidから情報を取得（既存データとの互換性のため、telopDataから直接取得をフォールバックとして使用）
  let name = telopData?.name ?? '';
  let question = telopData?.question ?? '';
  let genre = telopData?.genre != null ? String(telopData.genre) : '';
  const uid = telopData?.uid ? String(telopData.uid).trim() : '';
  let participantId = telopData?.participantId ? String(telopData.participantId) : '';
  let pickup = telopData?.pickup === true;

  // uidがある場合は参照先から取得
  if (uid) {
    try {
      // questions/normal/{uid}から取得
      const questionRef = ref(database, normalQuestionPath(uid));
      const questionSnap = await get(questionRef);
      if (questionSnap?.exists()) {
        const questionData = questionSnap.val() || {};
        if (!name && questionData.name) {
          name = String(questionData.name || '').trim();
        }
        if (!question && questionData.question) {
          question = String(questionData.question || '').trim();
        }
        if (!genre && questionData.genre) {
          genre = String(questionData.genre || '').trim();
        }
        // pickupはquestions/normalには存在しないため、questions/pickupの存在確認が必要
        // ただし、通常はquestions/normalに存在しない場合はpickupと判断
        if (questionData.type === 'pickup') {
          pickup = true;
        }
        // participantIdはtokenから取得する必要があるが、display.htmlでは不要な可能性が高い
        // 既存データとの互換性のため、telopDataから取得した値を保持
      } else {
        // questions/pickup/{uid}を確認
        const pickupRef = ref(database, pickupQuestionPath(uid));
        const pickupSnap = await get(pickupRef);
        if (pickupSnap?.exists()) {
          const pickupData = pickupSnap.val() || {};
          if (!name && pickupData.name) {
            name = String(pickupData.name || '').trim();
          }
          if (!question && pickupData.question) {
            question = String(pickupData.question || '').trim();
          }
          if (!genre && pickupData.genre) {
            genre = String(pickupData.genre || '').trim();
          }
          pickup = true;
        }
      }
    } catch (error) {
      logDisplayLinkWarn('Failed to fetch question data from uid', { uid, error });
      // エラー時は既存データをフォールバックとして使用
    }
  }

  const hasQuestion = !!(question && question.trim().length);

  // 完全正規化: sideTelopRightはnowShowingから削除（sideTelops/rightから取得可能）
  // applySideTelopsは既にsideTelops/rightを監視しているため、nowShowingから取得する必要はない

  if (!hasQuestion){
    logDisplayLinkInfo('Received nowShowing clear request', {
      eventId: channelEventId || null,
      scheduleId: channelScheduleId || null,
      previousName: prevName || null
    });
  } else {
    logDisplayLinkInfo('Received nowShowing payload', {
      eventId: channelEventId || null,
      scheduleId: channelScheduleId || null,
      uid: uid || null,
      participantId: participantId || null,
      pickup,
      name,
      hasGenre: !!genre
    });
  }

  if (!hasQuestion){
    // 非表示へ（座布団ごと退場）…中身は退場完了後に消す
    pendingClear = true;
    hideTelop();
    return;
  }

  // ラベル制御（Pick Up Question はラベル非表示）※ ここでは切り替え“しない”
  const isPickup = (n, flag) => flag === true || String(n).trim().toLowerCase().replace(/\s+/g,'') === 'pickupquestion';
  const willNoLabel = isPickup(name, pickup);
  // ★ nowShowing 更新時に前回値との差分を把握して、必要なDOMだけを入れ替える
  const nameChanged  = name.trim() !== prevName.trim();
  const qChanged     = question.trim() !== prevQuestion.trim();
  const prevGenreTrim = prevGenre.trim();
  const genreTrim   = genre.trim();
  const genreChanged = genreTrim !== prevGenreTrim;
  const labelChanged = (radioNameEl.classList.contains('no-label') !== willNoLabel);
  const nameOrLabelChanged = nameChanged || labelChanged;
  const hadGenre = prevGenreTrim.length > 0;
  const hasGenre = genreTrim.length > 0;
  const myToken     = ++updateToken;  // 後着優先

  // 座布団自体は出す（入場アニメは showTelop が担当）
  if (telopCanvas.classList.contains('hidden')) {
    // 初回は next を渡して入場（座布団サイズは telopIn アニメで表示）
    const next = { name, question, genre, noLabel: willNoLabel, uid, participantId, pickup };
    // 初回でも本文は先に適用してOK（入場はクラスで実施）
    radioNameEl.textContent = name;
    const genreText = genre.trim();
    genreValueEl.textContent = genreText;
    genrePanelEl.classList.toggle('is-empty', !genreText);
    questionEl.innerHTML    = applyRuby(question);
    radioNameEl.classList.toggle('no-label', willNoLabel);
    showTelop(next);
  } else {
    // 表示中：変化した要素を同時にフェードアウト
    const outs = [];
    if (nameOrLabelChanged) outs.push(fadeOut(radioNameEl));
    if (genreChanged && hadGenre) outs.push(fadeOut(genrePanelEl));
    if (qChanged)           outs.push(fadeOut(questionEl));
    if (outs.length){
      Promise.all(outs).then(async ()=>{
        if (myToken !== updateToken) return; // レース対策
        const next = { name, question, genre, noLabel: willNoLabel, uid, participantId, pickup };

        // ★ 変更開始＝showing（phase と updatedAt を更新）
        // 完全正規化: uidのみ保存
        const showingPayload = buildNowShowingPayload({ uid });
        reportRender('showing', { nowShowing: showingPayload });

        await fontsReady();
        await flipResize(next);              // サイズ補間（座布団も滑らか）
        if (myToken !== updateToken) return; // レース対策

        // テキストはクロスフェードで復帰
        if (nameOrLabelChanged) fadeIn(radioNameEl);
        if (genreChanged && hasGenre) fadeIn(genrePanelEl);
        if (qChanged)           fadeIn(questionEl);
        ensureTextVisible();

        // ★ 反映完了＝visible（nowShowing と updatedAt を確定）
        // 完全正規化: uidのみ保存
        const visiblePayload = buildNowShowingPayload({ uid });
        reportRender('visible', { nowShowing: visiblePayload });
      });
    } else {
      // 変更なしでも不可視が残っていたら強制復帰
      ensureTextVisible();
      // // 同一内容の再通知でも更新時刻を刻みたいなら↓を有効化
      // reportRender('visible', { nowShowing: { name, question } });
    }
  }
  prevName = name; prevQuestion = question; prevGenre = genre;
}

function subscribeNowShowing() {
  if (typeof nowShowingUnsubscribe === 'function') {
    nowShowingUnsubscribe();
  }
  if (!channelEventId || !nowShowingRef) {
    return;
  }
  const path = getNowShowingPath(channelEventId, channelScheduleId);
  logDisplayLinkInfo('Subscribing nowShowing stream', {
    path,
    eventId: channelEventId || null,
    scheduleId: channelScheduleId || null
  });
  nowShowingUnsubscribe = onValue(nowShowingRef, (snapshot) => {
    handleNowShowingSnapshot(snapshot).catch((error) => {
      logDisplayLinkError('Failed to handle nowShowing snapshot', error);
    });
  });
}

function subscribeSideTelops() {
  if (typeof sideTelopUnsubscribe === 'function') {
    sideTelopUnsubscribe();
  }
  if (!channelEventId || !sideTelopRef) {
    return;
  }
  const path = getSideTelopPath(channelEventId, channelScheduleId);
  logDisplayLinkInfo('Subscribing sideTelop stream', {
    path,
    eventId: channelEventId || null,
    scheduleId: channelScheduleId || null
  });
  sideTelopUnsubscribe = onValue(sideTelopRef, handleSideTelopPresetSnapshot, (error) => {
    logDisplayLinkWarn('Failed to subscribe sideTelop stream', error);
  });
}

function subscribeScheduleMetadata() {
  if (typeof scheduleMetadataUnsubscribe === 'function') {
    scheduleMetadataUnsubscribe();
  }
  const normalizedEvent = ensureString(channelEventId);
  const normalizedSchedule = ensureString(channelScheduleId);
  if (!normalizedEvent || !normalizedSchedule) {
    scheduleMetadataUnsubscribe = null;
    return;
  }
  const scheduleRef = ref(database, questionIntakeSchedulePath(normalizedEvent, normalizedSchedule));
  const eventRef = ref(database, questionIntakeEventPath(normalizedEvent));
  logDisplayLinkInfo('Subscribing schedule metadata stream', {
    eventId: normalizedEvent,
    scheduleId: normalizedSchedule
  });

  let eventUnsubscribe = null;
  let scheduleUnsubscribe = null;

  const updateFromMetadata = () => {
    refreshSideTelopFallbackFromMeta(normalizedEvent, normalizedSchedule).catch((err) => {
      logDisplayLinkWarn('Failed to refresh side telop from metadata', err);
    });
  };

  eventUnsubscribe = onValue(eventRef, () => {
    updateFromMetadata();
  }, (error) => {
    logDisplayLinkWarn('Failed to subscribe event metadata stream', error);
  });

  scheduleUnsubscribe = onValue(scheduleRef, () => {
    updateFromMetadata();
  }, (error) => {
    logDisplayLinkWarn('Failed to subscribe schedule metadata stream', error);
  });

  scheduleMetadataUnsubscribe = () => {
    if (typeof eventUnsubscribe === 'function') {
      eventUnsubscribe();
    }
    if (typeof scheduleUnsubscribe === 'function') {
      scheduleUnsubscribe();
    }
  };
}
