// display-monitor.js: オペレーター画面から、ディスプレイ（display.html）を見張ります。
// - ページ（display.html）があるか（開いたときに1回確かめる）
// - 選んでいるイベントのセッション（render/events/{eventId}/sessions）の購読
// - 在席（render/displayPresence）の購読と、古い在席の片付け（30秒ごと）
// 結果は app.state（displayAsset・displaySession・displaySessions・isDisplaySessionActive・channelAssignment）に入れ、
// 変わったら送出の操作・バナー・質問の一覧を作り直す。答えの出し方は display-status.js。
import { database, ref, onValue, remove, displayPresenceRootRef, getDisplayPresenceEntryRef } from "../shared/firebase/client.js";
import { displaySessionsPath } from "../shared/rtdb-paths.js";
import { error as logDisplayLinkError } from "../shared/display-link-logger.js";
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
} from "./display-status.js";

/** 古い在席を片付け、つながっているかを確かめ直す間隔 */
const CLEANUP_INTERVAL_MS = 30_000;
/** ここまで古い在席は、DB から消す */
const PRESENCE_REMOVE_AFTER_MS = DISPLAY_PRESENCE_STALE_THRESHOLD_MS * 1.5;

/**
 * display.html があるかを確かめます。HEAD が使えないサーバーでは GET で確かめる。
 * @returns {Promise<boolean | null>} 分からなかったら null
 */
async function probeDisplayAsset() {
  if (typeof window === "undefined" || typeof fetch !== "function") return true;
  let url;
  try {
    url = new URL("display.html", window.location.href).toString();
  } catch {
    return true;
  }
  const request = (method) => fetch(url, { method, cache: "no-store", credentials: "same-origin" });
  try {
    const head = await request("HEAD");
    if (head.status === 404) return false;
    if (head.ok) return true;
    if (head.status !== 405 && head.status !== 501) return null;
  } catch {
    // GET で確かめ直す
  }
  try {
    const get = await request("GET");
    if (get.status === 404) return false;
    return get.ok ? true : null;
  } catch {
    return null;
  }
}

export class DisplayMonitor {
  /** @param {import('./app.js').OperatorApp} app */
  constructor(app) {
    this.app = app;
    this.assetProbe = null;
    this.sessionUnsubscribe = null;
    /** セッションを購読しているイベント */
    this.sessionEventId = "";
    /** 表示に関わる中身の署名（期限だけが延びた書き込みでは作り直さない） */
    this.sessionSignature = null;
    this.presenceUnsubscribe = null;
    /** @type {ReturnType<typeof normalizeDisplayPresence>} */
    this.presence = [];
    this.cleanupTimer = 0;
  }

  get state() {
    return this.app.state;
  }

  /** 選んでいるイベントに、期限内の有効なセッションがあるか */
  hasActiveSession(now = Date.now()) {
    return liveDisplaySessions(this.state?.displaySessions, now).length > 0;
  }

  /** つながっていて、送出の購読も切れていないか */
  isOnline() {
    return !!this.state?.isDisplaySessionActive && this.state?.renderChannelOnline !== false;
  }

  // --- ページがあるか ----------------------------------------------------------

  probeAsset() {
    if (this.assetProbe) return this.assetProbe;
    this.state.displayAsset = DISPLAY_ASSET.CHECKING;
    this.assetProbe = probeDisplayAsset()
      .catch(() => null)
      .then((available) => {
        this.state.displayAsset = displayAssetStatusFrom(available);
        this.assetProbe = null;
        this.app.refreshActionPanel();
        this.app.uiRenderer.renderChannelBanner();
        return available;
      });
    return this.assetProbe;
  }

  // --- セッション --------------------------------------------------------------

  /** 選んでいるイベントが変わっていれば、セッションの購読を付け替えます */
  followActiveEvent() {
    const eventId = String(this.state?.activeEventId || "").trim();
    if (eventId !== this.sessionEventId) this.startSessions();
  }

  /** 選んでいるイベントのセッションの購読を（付け直して）始めます */
  startSessions() {
    this.stopSessions();
    const eventId = String(this.state?.activeEventId || "").trim();
    this.sessionEventId = eventId;
    if (!eventId) {
      this.state.displaySession = null;
      this.state.displaySessions = [];
      return;
    }
    this.sessionUnsubscribe = onValue(
      ref(database, displaySessionsPath(eventId)),
      (snapshot) => this.applySessions(snapshot.val() || null),
      (error) => logDisplayLinkError("Display session monitor error", error)
    );
  }

  stopSessions() {
    this.sessionUnsubscribe?.();
    this.sessionUnsubscribe = null;
    this.sessionSignature = null;
  }

  applySessions(raw) {
    const { activeSessions, representative } = collectLiveSessions(raw, Date.now());

    // ディスプレイは 20 秒ごとに期限を延ばす。表示に関わる中身が同じなら、期限だけを今のセッションに写し、
    // 一覧・バナー・競合の判定などは作り直さない（state.displaySession に代入すると質問一覧が読み直す）
    const signature = displaySessionSignature(activeSessions, representative);
    if (signature === this.sessionSignature && this.state.displaySession && representative) {
      const current = Array.isArray(this.state.displaySessions) ? this.state.displaySessions : [];
      activeSessions.forEach(({ uid, session }) => {
        const target = current.find((entry) => String(entry?.uid || "") === String(session?.uid || uid));
        if (target) copyVolatileSessionFields(target, session);
      });
      copyVolatileSessionFields(this.state.displaySession, representative);
      this.evaluate();
      return;
    }
    this.sessionSignature = signature;
    this.state.displaySession = representative;
    this.state.displaySessions = activeSessions.map(({ session }) => session);
    this.evaluate();

    // 日程の割り当ては、選んでいるイベントのものだけ
    const eventId = String(this.state?.activeEventId || "").trim();
    const assignment = sessionAssignment(representative) || this.app.channelManager.getDisplayAssignment();
    this.state.channelAssignment =
      eventId && assignment && String(assignment.eventId || "").trim() === eventId ? assignment : null;

    this.app.updateScheduleContext();
    this.app.refreshActionPanel();
    this.app.renderQuestions();
    this.app.uiRenderer.renderChannelBanner();
    this.app.channelManager.evaluateScheduleConflict();
  }

  // --- 在席 --------------------------------------------------------------------

  startPresence() {
    this.presenceUnsubscribe?.();
    this.presenceUnsubscribe = onValue(
      displayPresenceRootRef,
      (snapshot) => {
        this.presence = normalizeDisplayPresence(snapshot.val());
        this.cleanup();
      },
      (error) => logDisplayLinkError("Display presence monitor error", error)
    );
    this.scheduleCleanup();
  }

  scheduleCleanup() {
    if (this.cleanupTimer) return;
    this.cleanupTimer = setTimeout(() => {
      this.cleanupTimer = 0;
      this.cleanup();
    }, CLEANUP_INTERVAL_MS);
  }

  /** 古い在席を DB から消し、つながっているかを確かめ直します（セッションの期限切れも、ここで気づく） */
  cleanup() {
    const now = Date.now();
    this.presence.forEach((entry) => {
      if (now - (entry.seenAt || 0) > PRESENCE_REMOVE_AFTER_MS) {
        remove(getDisplayPresenceEntryRef(entry.uid)).catch(() => {});
      }
    });
    this.evaluate();
    this.scheduleCleanup();
  }

  // --- つながっているか ----------------------------------------------------------

  /** セッションと在席から、つながっているかを決め直し、変わったら知らせます */
  evaluate() {
    const state = this.state;
    const previous = state.isDisplaySessionActive;
    const connected = hasDisplayConnection({
      sessions: state.displaySessions,
      presence: this.presence,
      activeEventId: state.activeEventId,
      now: Date.now()
    });
    const next = !isDisplayAssetMissing(state.displayAsset) && connected;
    state.isDisplaySessionActive = next;

    if (next && state.renderChannelOnline === false) {
      this.app.uiRenderer.updateRenderAvailability(null);
    }
    if (state.displaySessionLastActive !== null && state.displaySessionLastActive !== next) {
      this.app.toast(
        next ? "ディスプレイと接続しました。" : "ディスプレイとの接続を確認できません。",
        next ? "success" : "error"
      );
    }
    state.displaySessionLastActive = next;
    if (previous !== next) this.app.refreshActionPanel();
  }

  /** 購読とタイマーをすべて止めます（ログアウトなど） */
  stop() {
    this.stopSessions();
    this.sessionEventId = "";
    this.presenceUnsubscribe?.();
    this.presenceUnsubscribe = null;
    if (this.cleanupTimer) clearTimeout(this.cleanupTimer);
    this.cleanupTimer = 0;
    this.presence = [];
  }
}
