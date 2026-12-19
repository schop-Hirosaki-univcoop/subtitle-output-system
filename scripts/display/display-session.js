// display-session.js: ディスプレイのセッション・在席（presence）・表示状態の報告をまとめています。
//
// - セッション: render/events/{eventId}/sessions/{uid}。ディスプレイが作り、20秒ごとに期限を延ばす（heartbeat）。
//   GAS の lockDisplaySchedule_ が、ここに割り当て（assignment）を書く。
// - 在席: render/displayPresence/{uid}。オペレーター画面がディスプレイの接続を知るために読む。切断時に消える。
// - 表示状態の報告: render/events/{eventId}/{scheduleId}/state。承認されたディスプレイだけが書ける。
//
// 前半は Firebase を使わない純粋な関数、後半はそれを使ってセッションを動かすコントローラーです。
// コントローラーは DB の関数・時計・タイマーを引数で受け取るため、Firebase なしでテストできます。
import { displayPresencePath, displaySessionPath, questionIntakeEventPath } from "../../src/lib/rtdb-paths.js";

export const DISPLAY_SESSION_TTL_MS = 60 * 1000;
export const HEARTBEAT_INTERVAL_MS = 20 * 1000;
export const SESSION_RETRY_DELAY_MS = 8 * 1000;
export const SESSION_RETRY_MAX_DELAY_MS = 30 * 1000;
export const ID_TOKEN_REFRESH_THRESHOLD_MS = 2 * 60 * 1000;

const trim = (value) => (typeof value === "string" ? value.trim() : "");

// --- 純粋な関数 ---------------------------------------------------------

/**
 * 新しいセッションのレコード。
 * displayKey は表示URLの合言葉（key）。ルールは、イベントの合言葉と合うセッションだけを受け付ける。
 * @param {{ uid: string, sessionId: string, now: number, eventId: string, scheduleId?: string, displayKey?: string }} params
 */
export function buildDisplaySession({ uid, sessionId, now, eventId, scheduleId, displayKey = "" }) {
  return {
    displayKey,
    uid,
    sessionId,
    status: "active",
    startedAt: now,
    lastSeenAt: now,
    expiresAt: now + DISPLAY_SESSION_TTL_MS,
    grantedBy: "client",
    eventId,
    scheduleId: scheduleId || null
  };
}

/**
 * heartbeat で書く項目（セッションの一部だけを update する）。
 * @param {{ now: number, eventId: string, scheduleId?: string }} params
 */
export function buildSessionHeartbeat({ now, eventId, scheduleId }) {
  return {
    lastSeenAt: now,
    expiresAt: now + DISPLAY_SESSION_TTL_MS,
    status: "active",
    eventId,
    scheduleId: scheduleId || null
  };
}

/** 期限の切れたセッションか（期限が無いものは切れていない扱い） */
export function isExpiredSession(session, now) {
  const expiresAt = Number(session && typeof session === "object" ? session.expiresAt || 0 : 0);
  return Boolean(expiresAt) && expiresAt <= now;
}

/**
 * 受け取ったセッションを、手元のセッションに重ねます。
 * イベントと日程は、セッションの値が無ければ割り当て（assignment）の値を使います。
 * 別のディスプレイ（uid が違う）のセッションなら null を返します。
 * @param {Record<string, unknown> | null} previous
 * @param {unknown} value render/events/{eventId}/sessions/{uid} の値
 * @param {string} currentUid
 */
export function mergeSessionSnapshot(previous, value, currentUid = "") {
  if (!value || typeof value !== "object") {
    return null;
  }
  const sessionUid = trim(value.uid);
  if (currentUid && sessionUid && currentUid !== sessionUid) {
    return null;
  }
  const assignment = value.assignment && typeof value.assignment === "object" ? value.assignment : null;
  return {
    ...(previous || {}),
    ...value,
    assignment,
    eventId: trim(value.eventId) || trim(assignment?.eventId),
    scheduleId: trim(value.scheduleId) || trim(assignment?.scheduleId)
  };
}

/**
 * セッション（と割り当て）から、ディスプレイが表示するチャンネルを決めます。
 * URL でイベントや日程を指定しているときは、それを変えません（別のイベントの割り当ては無視する）。
 * @param {Record<string, unknown> | null} session
 * @param {{ eventPinned: boolean, schedulePinned: boolean, eventId: string, scheduleId: string }} current
 * @returns {{ eventId: string, scheduleId: string } | null} 変えないときは null
 */
export function resolveChannelFromSession(session, current) {
  if (!session || typeof session !== "object") {
    return null;
  }
  const assignment = session.assignment && typeof session.assignment === "object" ? session.assignment : null;
  const assignedEvent = trim(session.eventId) || trim(assignment?.eventId);
  const assignedSchedule = trim(session.scheduleId) || trim(assignment?.scheduleId);
  if (!current.eventPinned) {
    if (!assignedEvent) {
      return null;
    }
    return { eventId: assignedEvent, scheduleId: current.schedulePinned ? current.scheduleId : assignedSchedule };
  }
  if (!assignedEvent || assignedEvent !== current.eventId || current.schedulePinned) {
    return null;
  }
  return { eventId: current.eventId, scheduleId: assignedSchedule };
}

/**
 * 在席（render/displayPresence/{uid}）のレコード。
 * イベントは URL などで決めたチャンネルのイベントを使う（割り当てで変わると、別のイベントの操作に混ざるため）。
 */
export function buildPresencePayload({ uid, session, active, reason, now, channel, serverTimestamp }) {
  const assignment = session?.assignment && typeof session.assignment === "object" ? session.assignment : null;
  const payload = {
    uid,
    sessionId: session.sessionId,
    status: active ? "active" : "pending",
    reason: typeof reason === "string" ? reason : "heartbeat",
    updatedBy: "display",
    version: "v2",
    clientTimestamp: now,
    lastSeenAt: serverTimestamp
  };
  const assign = (value, key) => {
    const trimmed = trim(value);
    if (trimmed) {
      payload[key] = trimmed;
    }
  };
  assign(channel.eventId, "eventId");
  assign(session.scheduleId, "scheduleId");
  assign(assignment?.eventId, "assignmentEventId");
  assign(assignment?.scheduleId, "assignmentScheduleId");
  assign(channel.eventId, "channelEventId");
  assign(channel.scheduleId, "channelScheduleId");
  return payload;
}

/** ルールで拒まれたエラーか */
export function isPermissionDenied(error) {
  const code = String(error?.code || "").toUpperCase();
  return code === "PERMISSION_DENIED" || /permission[_ ]denied/i.test(String(error?.message || ""));
}

function cloneInfo(info) {
  if (!info) return {};
  try {
    return JSON.parse(JSON.stringify(info));
  } catch (_) {
    return { ...info };
  }
}

// --- コントローラー -----------------------------------------------------

/**
 * ディスプレイのセッションを動かすコントローラーを作ります。
 * @param {{
 *   database: unknown,
 *   auth: { currentUser: null | { uid: string, getIdToken: Function, stsTokenManager?: { expirationTime?: number|string } } },
 *   ops: { ref: Function, get: Function, set: Function, update: Function, remove: Function, onValue: Function, onDisconnect: Function, serverTimestamp: Function },
 *   getChannel: () => { eventId: string, scheduleId: string },
 *   getRenderRef: () => unknown,
 *   getDisplayKey?: () => string,
 *   onSession?: (session: Record<string, unknown>) => void,
 *   logger: { info: Function, warn: Function, error: Function },
 *   now?: () => number,
 *   randomId?: () => string,
 *   timers?: { setTimeout: Function, clearTimeout: Function, setInterval: Function, clearInterval: Function }
 * }} deps
 */
export function createDisplaySessionController(deps) {
  const {
    database,
    auth,
    ops,
    getChannel,
    getRenderRef,
    getDisplayKey = () => "",
    onSession = () => {},
    logger,
    now = () => Date.now(),
    randomId = () => crypto.randomUUID(),
    timers = globalThis
  } = deps;

  const state = {
    session: null,
    active: false,
    beginInFlight: null,
    heartbeatTimer: null,
    retryTimer: null,
    pendingRender: null,
    pendingFlushTimer: null,
    reportSuppressedLogged: false,
    latestIdToken: null,
    sessionUnsubscribe: null,
    presenceRef: null,
    presenceUid: "",
    presenceDisconnect: null
  };

  const currentUid = () => trim(auth.currentUser?.uid);
  const sessionRefFor = (eventId, uid) => ops.ref(database, displaySessionPath(eventId, uid));

  function clearTimer(key, clear = timers.clearTimeout) {
    if (state[key]) {
      clear(state[key]);
      state[key] = null;
    }
  }

  function setActive(active) {
    state.active = active === true;
    if (state.active) {
      state.reportSuppressedLogged = false;
      flushPendingRender("session ready");
    }
  }

  function scheduleRetry(delayMs = SESSION_RETRY_DELAY_MS) {
    if (state.retryTimer) return;
    state.retryTimer = timers.setTimeout(() => {
      state.retryTimer = null;
      if (!auth.currentUser) return;
      begin().catch((error) => {
        logger.error("Display session restart failed", error);
        scheduleRetry(Math.min(delayMs * 1.5, SESSION_RETRY_MAX_DELAY_MS));
      });
    }, delayMs);
  }

  function stopHeartbeat() {
    clearTimer("heartbeatTimer", timers.clearInterval);
  }

  function startHeartbeat(reason = "session-start") {
    stopHeartbeat();
    heartbeat(reason).catch((error) => logger.warn("Display presence bootstrap failed", error));
    state.heartbeatTimer = timers.setInterval(() => {
      heartbeat("interval").catch((error) => logger.warn("Display presence heartbeat failed", error));
    }, HEARTBEAT_INTERVAL_MS);
  }

  /** セッションを作ります（同時に呼ばれても1回だけ）。 */
  function begin() {
    if (state.beginInFlight) return state.beginInFlight;
    const uid = currentUid();
    if (!uid) return Promise.resolve(undefined);
    const { eventId, scheduleId } = getChannel();
    if (!eventId) {
      logger.error("Display session: eventId is required", { uid });
      // イベントが無いときは、セッションを作らずに在席だけで動く
      setActive(false);
      return Promise.resolve(null);
    }
    state.beginInFlight = (async () => {
      clearTimer("retryTimer");
      try {
        const at = now();
        const sessionRef = sessionRefFor(eventId, uid);
        try {
          const snapshot = await ops.get(sessionRef);
          const current = snapshot.exists() ? snapshot.val() : null;
          if (isExpiredSession(current, at)) {
            await ops.remove(sessionRef);
          }
        } catch (error) {
          logger.warn("Failed to check existing session", error);
        }
        // 合言葉が無い・違うと、ルールで拒まれる（main.js が起動時に案内を出す）
        const displayKey = trim(getDisplayKey());
        const session = buildDisplaySession({ uid, sessionId: randomId(), now: at, eventId, scheduleId, displayKey });
        await ops.set(sessionRef, session);
        state.session = session;
        subscribe();
        onSession(state.session);
        logger.info("Display session established", { uid, sessionId: session.sessionId });
        setActive(true);
        startHeartbeat();
        return state.session;
      } catch (error) {
        setActive(false);
        scheduleRetry();
        throw error;
      } finally {
        state.beginInFlight = null;
      }
    })();
    return state.beginInFlight;
  }

  /**
   * セッションの場所が消えていたとき（heartbeat がルールで拒まれたとき）の処理。
   * イベントが残っていればセッションを作り直し、削除されていれば作り直さない（削除したイベントの下にデータを残さない）。
   */
  async function recoverLostSession(eventId, uid) {
    let eventExists = false;
    try {
      // セッションが残っているなら、拒まれた理由はほかにある。作り直すと割り当て（assignment）が消えるので何もしない
      const sessionSnapshot = await ops.get(sessionRefFor(eventId, uid));
      if (sessionSnapshot.exists()) {
        return;
      }
      const snapshot = await ops.get(ops.ref(database, questionIntakeEventPath(eventId)));
      eventExists = snapshot.exists();
    } catch (error) {
      logger.warn("Failed to check event for session recovery", error);
      return;
    }
    if (!eventExists) {
      logger.error("Display session lost and the event no longer exists; not recreating", { eventId });
      stopHeartbeat();
      state.session = null;
      setActive(false);
      return;
    }
    logger.warn("Display session lost; recreating", { eventId });
    state.session = null;
    setActive(false);
    await begin();
  }

  async function heartbeat(reason = "heartbeat") {
    if (!state.session?.sessionId) {
      await begin();
      return;
    }
    const uid = currentUid();
    const { eventId, scheduleId } = getChannel();
    if (!uid || !eventId) {
      await syncPresence(reason);
      return;
    }
    try {
      const update = buildSessionHeartbeat({ now: now(), eventId, scheduleId });
      await ops.update(sessionRefFor(eventId, uid), update);
      state.session = { ...state.session, ...update };
      await syncPresence(reason);
    } catch (error) {
      logger.warn("Display presence heartbeat error", error);
      if (isPermissionDenied(error)) {
        // 一部の項目だけを書く update は、セッションの場所が無いとルールで拒まれる
        await recoverLostSession(eventId, uid);
      }
    }
  }

  function handleSessionSnapshot(snapshot) {
    const value = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    if (!value || typeof value !== "object") {
      return;
    }
    logger.info("Display session snapshot received", {
      sessionId: trim(value.sessionId) || null,
      status: trim(value.status) || null,
      expiresAt: typeof value.expiresAt !== "undefined" ? value.expiresAt : null,
      eventId: trim(value.eventId) || null,
      scheduleId: trim(value.scheduleId) || null
    });
    const merged = mergeSessionSnapshot(state.session, value, currentUid());
    if (!merged) {
      return;
    }
    state.session = merged;
    onSession(state.session);
    // オペレーター画面が割り当ての変化を知れるように、在席も書き直す
    syncPresence("session-snapshot").catch(() => {});
  }

  /** いまのチャンネルのセッションを購読し直します。 */
  function subscribe() {
    if (typeof state.sessionUnsubscribe === "function") {
      state.sessionUnsubscribe();
      state.sessionUnsubscribe = null;
    }
    const uid = currentUid();
    const { eventId } = getChannel();
    if (!uid || !eventId) {
      return;
    }
    state.sessionUnsubscribe = ops.onValue(sessionRefFor(eventId, uid), handleSessionSnapshot);
  }

  function presenceRefFor(uid) {
    if (state.presenceRef && state.presenceUid === uid) {
      return state.presenceRef;
    }
    state.presenceUid = uid;
    state.presenceRef = ops.ref(database, displayPresencePath(uid));
    return state.presenceRef;
  }

  function releasePresence() {
    const { presenceRef, presenceUid, presenceDisconnect } = state;
    state.presenceRef = null;
    state.presenceUid = "";
    state.presenceDisconnect = null;
    const cancel = () => {
      if (presenceDisconnect) {
        presenceDisconnect.cancel().catch(() => {});
      }
    };
    if (!presenceRef || !presenceUid) {
      cancel();
      return;
    }
    ops.remove(presenceRef).then(cancel, cancel);
  }

  function registerPresenceDisconnect(entryRef) {
    if (!entryRef || state.presenceDisconnect) {
      return;
    }
    try {
      const handle = ops.onDisconnect(entryRef);
      state.presenceDisconnect = handle;
      handle.remove().catch(() => {});
    } catch (error) {
      logger.warn("Failed to register display presence disconnect", error);
    }
  }

  async function refreshIdToken(user) {
    try {
      const expiresRaw = user.stsTokenManager?.expirationTime;
      const expiresAt = typeof expiresRaw === "number" ? expiresRaw : Number(expiresRaw || 0);
      const force = !state.latestIdToken || !expiresAt || expiresAt - now() <= ID_TOKEN_REFRESH_THRESHOLD_MS;
      state.latestIdToken = await user.getIdToken(force);
    } catch (error) {
      logger.warn("Failed to refresh idToken for presence sync", error);
    }
  }

  async function syncPresence(reason = "heartbeat") {
    const user = auth.currentUser;
    const uid = currentUid();
    if (!user || !uid || !state.session?.sessionId) {
      return;
    }
    const entryRef = presenceRefFor(uid);
    await refreshIdToken(user);
    const payload = buildPresencePayload({
      uid,
      session: state.session,
      active: state.active,
      reason,
      now: now(),
      channel: getChannel(),
      serverTimestamp: ops.serverTimestamp()
    });
    try {
      await ops.set(entryRef, payload);
      registerPresenceDisconnect(entryRef);
      setActive(true);
    } catch (error) {
      logger.warn("Display presence sync failed", error);
    }
  }

  // --- 表示状態の報告（render/events/{eventId}/{scheduleId}/state） ---

  function schedulePendingFlush(delayMs = 5000) {
    if (state.pendingFlushTimer) return;
    state.pendingFlushTimer = timers.setTimeout(() => {
      state.pendingFlushTimer = null;
      if (!state.pendingRender) return;
      if (!state.active) {
        scheduleRetry();
        return;
      }
      logger.info("Retrying deferred render_state update after session resume.");
      flushPendingRender("retry");
    }, delayMs);
  }

  function flushPendingRender(reason) {
    if (!state.pendingRender) return;
    if (!state.active) {
      scheduleRetry();
      return;
    }
    const pending = state.pendingRender;
    logger.info(`Flushing deferred render_state update (${reason || "unspecified"}).`);
    state.pendingRender = null;
    report(pending.phase, pending.info, { force: true });
  }

  /**
   * 表示状態を報告します。セッションが有効になるまでは最後の1件だけを持っておき、有効になったら書きます。
   * @returns {Promise<void>}
   */
  function report(phase, info = {}, { force = false } = {}) {
    if (!force && !state.active) {
      state.pendingRender = { phase, info: cloneInfo(info) };
      if (!state.reportSuppressedLogged) {
        logger.info("render_state update deferred until display session is active.");
        state.reportSuppressedLogged = true;
      }
      schedulePendingFlush(2000);
      begin().catch(() => {});
      return Promise.resolve();
    }
    const renderRef = getRenderRef();
    if (!renderRef) {
      // チャンネル（イベント）が決まっていないときは、報告する場所が無い
      return Promise.resolve();
    }
    const payload = { phase, updatedAt: ops.serverTimestamp(), ...info };
    return ops
      .update(renderRef, payload)
      .then(() => {
        state.pendingRender = null;
        clearTimer("pendingFlushTimer");
        state.reportSuppressedLogged = false;
        setActive(true);
      })
      .catch((error) => {
        if (isPermissionDenied(error)) {
          // 承認される前などは書けない。セッションを作り直してから、もう一度書く
          state.pendingRender = { phase, info: cloneInfo(info) };
          setActive(false);
          logger.warn("render_state update denied; retrying after session renewal.", error);
          schedulePendingFlush();
          scheduleRetry();
          return;
        }
        logger.error("render_state update failed", error);
      });
  }

  /** ログアウトしたときなどに、すべての状態とタイマーを片付けます。 */
  function reset() {
    state.session = null;
    state.active = false;
    state.reportSuppressedLogged = false;
    state.pendingRender = null;
    clearTimer("pendingFlushTimer");
    clearTimer("retryTimer");
    stopHeartbeat();
    releasePresence();
    state.latestIdToken = null;
    state.beginInFlight = null;
  }

  return {
    begin,
    heartbeat,
    reset,
    report,
    subscribe,
    syncPresence,
    releasePresence,
    stopHeartbeat,
    get session() {
      return state.session;
    },
    get active() {
      return state.active;
    }
  };
}
