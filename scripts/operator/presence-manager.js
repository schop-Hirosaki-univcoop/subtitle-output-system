// presence-manager.js: オペレーターのプレゼンス管理を担当します。
import { auth } from "./firebase.js";
import {
  getOperatorPresenceEventRef,
  getOperatorPresenceEntryRef,
  operatorPresenceRootRef,
  set,
  update,
  remove,
  serverTimestamp,
  onDisconnect,
  get,
  operatorPresenceStore
} from "./firebase.js";
import { derivePresenceScheduleKey as sharedDerivePresenceScheduleKey } from "../shared/presence-keys.js";
import { normalizeScheduleId, buildScheduleKey } from "../shared/channel-paths.js";

const OPERATOR_PRESENCE_HEARTBEAT_MS = 60_000;

/**
 * プレゼンス管理クラス
 * オペレーターのプレゼンス（在席状態）を管理します。
 */
export class PresenceManager {
  constructor(app) {
    this.app = app;
    // 自分の在席（render/events/{eventId}/operatorPresence/{sessionId}）の書き込み
    this.sessionId = this.generatePresenceSessionId();
    this.entryKey = "";
    this.entryRef = null;
    /** 接続が切れたら在席を消す onDisconnect の操作 */
    this.disconnectOp = null;
    this.heartbeatTimer = null;
    /** 前回書いた中身（同じなら書かない） */
    this.lastSignature = "";
    this.syncQueued = false;
    // 前のセッションの在席を引き継ぐ（prime）・同じ人の古い在席を消す（purge）。重ならないよう、要求ごとに番号を振る
    this.primePromise = null;
    this.primedEventId = "";
    this.primeRequestId = 0;
    this.primeTargetEventId = "";
    this.purgePromise = null;
    this.purgeUid = "";
    this.purgeExclude = "";
    this.purgeRequestId = 0;
    // ほかのオペレーターの在席の購読
    this.subscribedEventId = "";
    this.unsubscribe = null;
  }

  /** ログインした人が変わったとき：新しいセッションで在席を始め直します（古い在席は purge で消す） */
  resetSession() {
    this.stopOperatorPresenceHeartbeat();
    this.syncQueued = false;
    this.entryKey = "";
    this.entryRef = null;
    this.lastSignature = "";
    this.sessionId = this.generatePresenceSessionId();
    this.primedEventId = "";
    this.primePromise = null;
    this.primeTargetEventId = "";
  }

  /** ほかのオペレーターの在席の購読をやめます */
  stopSubscription() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.subscribedEventId = "";
  }

  /**
   * オペレーターpresence用のセッションIDを生成します。
   * crypto APIの利用可否に応じて最適な乱数生成手段を選択します。
   * @returns {string}
   */
  generatePresenceSessionId() {
    if (typeof crypto !== "undefined") {
      if (typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
      }
      if (typeof crypto.getRandomValues === "function") {
        const array = new Uint8Array(16);
        crypto.getRandomValues(array);
        return Array.from(array, (value) => value.toString(16).padStart(2, "0")).join("");
      }
    }
    return `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  /**
   * presenceデータから比較・集計に利用する一意のキーを導出します。
   * scheduleKey > scheduleId > label > entryIdの優先順位で構成します。
   * @param {string} eventId
   * @param {object} payload
   * @param {string} entryId
   * @returns {string}
   */
  derivePresenceScheduleKey(eventId, payload = {}, entryId = "") {
    return sharedDerivePresenceScheduleKey(eventId, payload, entryId);
  }

  /**
   * オペレーターpresenceの監視対象を切り替えます。
   * イベントが変わった際には既存購読を解除し、新しいイベントのpresenceノードを監視します。
   */
  refreshOperatorPresenceSubscription() {
    const { eventId } = this.app.getActiveChannel();
    const nextEventId = String(eventId || "").trim();
    if (this.subscribedEventId === nextEventId) {
      return;
    }
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.primedEventId && this.primedEventId !== nextEventId) {
      this.primedEventId = "";
    }
    this.subscribedEventId = nextEventId;
    this.app.state.operatorPresenceEventId = nextEventId;
    this.app.state.operatorPresenceByUser = new Map();
    if (!nextEventId) {
      this.app.state.operatorPresenceSelf = null;
      this.app.renderChannelBanner();
      this.app.evaluateScheduleConflict();
      return;
    }

    // イベント管理画面と同じ購読を使う（operator-presence-store.js）
    this.unsubscribe = operatorPresenceStore.watch(
      nextEventId,
      (rawPresenceData) => {
        const presenceMap = new Map();
        Object.entries(rawPresenceData).forEach(([entryId, payload]) => {
          presenceMap.set(String(entryId), payload || {});
        });
        this.app.state.operatorPresenceEventId = nextEventId;
        this.app.state.operatorPresenceByUser = presenceMap;
        const selfResolution = this.resolveSelfPresenceEntry(nextEventId, presenceMap);
        let selfEntry = null;
        if (selfResolution) {
          const { payload, sessionId: resolvedSessionId, duplicates } = selfResolution;
          selfEntry = payload ? { ...payload, sessionId: resolvedSessionId || String(payload.sessionId || "") } : null;
          if (resolvedSessionId) {
            this.adoptOperatorPresenceSession(nextEventId, resolvedSessionId);
          }
          if (Array.isArray(duplicates) && duplicates.length) {
            duplicates.forEach((duplicate) => {
              const duplicateSessionId = String(duplicate?.sessionId || duplicate?.entryId || "").trim();
              if (!duplicateSessionId || duplicateSessionId === resolvedSessionId) {
                return;
              }
              try {
                remove(getOperatorPresenceEntryRef(nextEventId, duplicateSessionId)).catch(() => {});
              } catch (error) {
                // Ignore removal failures.
              }
            });
          }
        } else {
          const sessionId = String(this.sessionId || "").trim();
          if (sessionId && presenceMap.has(sessionId)) {
            selfEntry = presenceMap.get(sessionId) || null;
          }
        }
        this.app.state.operatorPresenceSelf = selfEntry || null;
        this.app.renderChannelBanner();
        this.app.evaluateScheduleConflict();
      },
      () => {}
    );
  }

  /**
   * presenceに自身のセッションを登録する準備を行います。
   * 書き込み競合を避けるため、既存のエントリを確認しながら初期データを投入します。
   * @param {string} eventId
   * @returns {Promise<void>}
   */
  primeOperatorPresenceSession(eventId = "") {
    const ensureString = (value) => String(value ?? "").trim();
    const normalizedEventId = ensureString(eventId);
    const uid = ensureString(this.app.operatorIdentity?.uid || auth.currentUser?.uid || "");
    if (!normalizedEventId || !uid) {
      this.primedEventId = normalizedEventId ? normalizedEventId : "";
      return Promise.resolve();
    }
    if (this.primedEventId === normalizedEventId && !this.primePromise) {
      return Promise.resolve();
    }
    const presenceMap = this.app.state?.operatorPresenceByUser instanceof Map ? this.app.state.operatorPresenceByUser : null;
    if (presenceMap && presenceMap.size) {
      const resolution = this.resolveSelfPresenceEntry(normalizedEventId, presenceMap);
      const resolvedSessionId = ensureString(resolution?.sessionId);
      if (resolvedSessionId) {
        this.primedEventId = normalizedEventId;
        this.adoptOperatorPresenceSession(normalizedEventId, resolvedSessionId);
        return Promise.resolve();
      }
    }
    if (this.primePromise) {
      if (this.primeTargetEventId === normalizedEventId) {
        return this.primePromise;
      }
    }
    const requestId = ++this.primeRequestId;
    this.primeTargetEventId = normalizedEventId;
    const primePromise = get(getOperatorPresenceEventRef(normalizedEventId))
      .then((snapshot) => {
        if (this.primeRequestId !== requestId) {
          return;
        }
        if (!snapshot.exists()) {
          return;
        }
        const rawPresenceData = snapshot.val();
        if (!rawPresenceData || typeof rawPresenceData !== "object") {
          return;
        }
        let resolvedSessionId = "";
        Object.entries(rawPresenceData).some(([entryId, payload]) => {
          if (resolvedSessionId) {
            return true;
          }
          if (!payload || typeof payload !== "object") {
            return false;
          }
          const entryUid = ensureString(payload.uid);
          if (!entryUid || entryUid !== uid) {
            return false;
          }
          const sessionId = ensureString(payload.sessionId) || ensureString(entryId);
          if (!sessionId) {
            return false;
          }
          resolvedSessionId = sessionId;
          return true;
        });
        if (resolvedSessionId) {
          this.adoptOperatorPresenceSession(normalizedEventId, resolvedSessionId);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (this.primeRequestId === requestId) {
          this.primePromise = null;
          this.primedEventId = normalizedEventId;
          this.primeTargetEventId = "";
        }
      });
    this.primePromise = primePromise;
    return primePromise;
  }

  /**
   * presence一覧から自身に該当するエントリを特定します。
   * セッションIDの競合や重複がある場合には整理された結果を返します。
   * @param {string} eventId
   * @param {Map<string, any>} presenceMap
   * @returns {{ payload: any, sessionId: string, duplicates: any[] }|null}
   */
  resolveSelfPresenceEntry(eventId, presenceMap) {
    const ensureString = (value) => String(value ?? "").trim();
    const normalizedEventId = ensureString(eventId);
    if (!normalizedEventId) {
      return null;
    }
    const selfUid = ensureString(this.app.operatorIdentity?.uid || auth.currentUser?.uid || "");
    if (!selfUid) {
      return null;
    }
    const map = presenceMap instanceof Map ? presenceMap : new Map();
    const entries = [];
    map.forEach((entryPayload, entryId) => {
      if (!entryPayload) {
        return;
      }
      const valueEventId = ensureString(entryPayload.eventId);
      if (valueEventId && valueEventId !== normalizedEventId) {
        return;
      }
      const valueUid = ensureString(entryPayload.uid);
      if (!valueUid || valueUid !== selfUid) {
        return;
      }
      const normalizedEntryId = ensureString(entryId);
      const sessionId = ensureString(entryPayload.sessionId) || normalizedEntryId;
      if (!sessionId) {
        return;
      }
      const timestamp = Number(entryPayload.clientTimestamp || entryPayload.updatedAt || 0) || 0;
      entries.push({
        entryId: normalizedEntryId,
        sessionId,
        payload: entryPayload,
        timestamp
      });
    });
    if (!entries.length) {
      return null;
    }
    const existingSessionId = ensureString(this.sessionId);
    let canonical = null;
    if (existingSessionId) {
      canonical = entries.find((entry) => entry.sessionId === existingSessionId) || null;
    }
    if (!canonical) {
      entries.sort((a, b) => {
        if (b.timestamp !== a.timestamp) {
          return (b.timestamp || 0) - (a.timestamp || 0);
        }
        return a.sessionId.localeCompare(b.sessionId);
      });
      canonical = entries[0];
    }
    const duplicates = entries.filter((entry) => entry !== canonical);
    return {
      eventId: normalizedEventId,
      entryId: canonical.entryId,
      sessionId: canonical.sessionId,
      payload: canonical.payload,
      duplicates
    };
  }

  /**
   * 自身のセッションIDが変化した場合にローカル状態を更新し、新しいIDでpresence監視を継続します。
   * @param {string} eventId
   * @param {string} sessionId
   */
  adoptOperatorPresenceSession(eventId, sessionId) {
    const ensureString = (value) => String(value ?? "").trim();
    const normalizedEventId = ensureString(eventId);
    const normalizedSessionId = ensureString(sessionId);
    if (!normalizedEventId || !normalizedSessionId) {
      return;
    }
    const currentSessionId = ensureString(this.sessionId);
    if (currentSessionId === normalizedSessionId) {
      const currentKey = ensureString(this.entryKey);
      if (currentKey !== `${normalizedEventId}/${normalizedSessionId}`) {
        this.entryKey = "";
        this.entryRef = null;
        this.lastSignature = "";
        this.queueOperatorPresenceSync();
      }
      return;
    }
    this.stopOperatorPresenceHeartbeat();
    if (this.disconnectOp && typeof this.disconnectOp.cancel === "function") {
      try {
        this.disconnectOp.cancel().catch(() => {});
      } catch (error) {
        // Ignore disconnect cancellation errors.
      }
    }
    this.disconnectOp = null;
    this.entryRef = null;
    this.entryKey = "";
    this.lastSignature = "";
    this.sessionId = normalizedSessionId;
    this.queueOperatorPresenceSync();
  }

  /**
   * 現在のユーザーに紐づく古いpresenceエントリを全イベントから削除します。
   * sessionIdを指定した場合はそのエントリを除外します。
   * @param {string} uid
   * @param {{ excludeSessionId?: string }} [options]
   * @returns {Promise<void>}
   */
  purgeOperatorPresenceSessionsForUser(uid = "", options = {}) {
    const ensureString = (value) => String(value ?? "").trim();
    const normalizedUid = ensureString(uid || this.app.operatorIdentity?.uid || auth.currentUser?.uid || "");
    if (!normalizedUid) {
      return Promise.resolve();
    }
    const excludeSessionId = ensureString(options?.excludeSessionId);
    if (
      this.purgePromise &&
      this.purgeUid === normalizedUid &&
      this.purgeExclude === excludeSessionId
    ) {
      return this.purgePromise;
    }
    const requestId = ++this.purgeRequestId;
    this.purgeUid = normalizedUid;
    this.purgeExclude = excludeSessionId;
    const rootRef = operatorPresenceRootRef;
    const purgePromise = get(rootRef)
      .then((snapshot) => {
        if (!snapshot || typeof snapshot.exists !== "function" || !snapshot.exists()) {
          return;
        }
        const removals = [];
        snapshot.forEach((eventSnap) => {
          const eventId = ensureString(eventSnap.key);
          if (!eventId || typeof eventSnap.forEach !== "function") {
            return;
          }
          eventSnap.forEach((entrySnap) => {
            const entryPayload = entrySnap && typeof entrySnap.val === "function" ? entrySnap.val() || {} : {};
            const entryUid = ensureString(entryPayload.uid);
            if (!entryUid || entryUid !== normalizedUid) {
              return;
            }
            const sessionId = ensureString(entryPayload.sessionId || entrySnap.key);
            if (excludeSessionId && sessionId === excludeSessionId) {
              return;
            }
            if (!sessionId) {
              return;
            }
            removals.push(remove(getOperatorPresenceEntryRef(eventId, sessionId)).catch(() => {}));
          });
        });
        if (removals.length) {
          return Promise.all(removals).catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (this.purgeRequestId === requestId) {
          this.purgePromise = null;
          this.purgeUid = "";
          this.purgeExclude = "";
        }
      });
    this.purgePromise = purgePromise;
    return purgePromise;
  }

  /**
   * presence同期処理を次のマイクロタスクに遅延させ、短時間に複数回呼ばれた場合もまとめて実行します。
   */
  queueOperatorPresenceSync() {
    if (this.syncQueued) {
      return;
    }
    this.syncQueued = true;
    Promise.resolve().then(() => {
      this.syncQueued = false;
      this.syncOperatorPresence();
    });
  }

  /**
   * 現在のオペレーター状態をpresenceツリーに反映します。
   * 書き込みは必要な場合のみ行い、サーバータイムスタンプで同期性を確保します。
   * @param {string} reason
   * @param {object} options
   * @returns {Promise<void>}
   */
  syncOperatorPresence(reason = "context-sync", options = {}) {
    const primePending = Boolean(this.primePromise);
    const user = this.app.operatorIdentity?.uid ? this.app.operatorIdentity : auth.currentUser || null;
    const uid = String(user?.uid || "").trim();
    if (!uid || !this.app.isAuthorized) {
      this.clearOperatorPresence();
      return;
    }

    const context = this.app.pageContext || {};
    const contextConfirmed = context.selectionConfirmed === true;
    const selectionConfirmed = contextConfirmed && this.app.state?.selectionConfirmed === true;
    const eventId = selectionConfirmed
      ? String(this.app.state?.activeEventId || context.eventId || "").trim()
      : "";
    if (!selectionConfirmed || !eventId) {
      this.clearOperatorPresence();
      return;
    }

    if (primePending) {
      return;
    }

    const ensureString = (value) => String(value ?? "").trim();
    const committedScheduleId = selectionConfirmed ? ensureString(this.app.state?.committedScheduleId) : "";
    const committedScheduleLabel = selectionConfirmed ? ensureString(this.app.state?.committedScheduleLabel) : "";
    const committedScheduleKey = selectionConfirmed ? ensureString(this.app.state?.committedScheduleKey) : "";
    const intentScheduleId = ensureString(this.app.state?.operatorPresenceIntentId);
    const intentScheduleLabel = ensureString(this.app.state?.operatorPresenceIntentLabel);
    const intentScheduleKey = ensureString(this.app.state?.operatorPresenceIntentKey);
    const activeScheduleId = selectionConfirmed
      ? ensureString(this.app.state?.activeScheduleId || context.scheduleId || "")
      : "";
    const activeScheduleLabel = selectionConfirmed
      ? ensureString(this.app.state?.activeScheduleLabel || context.scheduleLabel || "")
      : "";
    const activeScheduleKey = selectionConfirmed
      ? ensureString(
          this.app.state?.currentSchedule ||
            this.app.state?.lastNormalSchedule ||
            context.scheduleKey || ""
        )
      : "";
    const previousPresence = this.app.state?.operatorPresenceSelf || null;
    const allowPresenceFallback =
      typeof options?.allowFallback === "boolean"
        ? options.allowFallback
        : reason === "heartbeat";
    const useActiveSchedule = options?.useActiveSchedule !== false;
    const publishScheduleOption = options?.publishSchedule;
    const sessionId = ensureString(this.sessionId) || this.generatePresenceSessionId();

    const schedulePublicationExplicit = publishScheduleOption === true;
    const scheduleSuppressed =
      publishScheduleOption === false || (!selectionConfirmed && !schedulePublicationExplicit);
    const activeScheduleAvailable =
      useActiveSchedule && (activeScheduleKey || activeScheduleId || activeScheduleLabel);
    const shouldPublishSchedule =
      schedulePublicationExplicit ||
      (!scheduleSuppressed &&
        (committedScheduleKey || intentScheduleKey || intentScheduleId || intentScheduleLabel || activeScheduleAvailable));

    let scheduleId = "";
    let scheduleLabel = "";
    let scheduleKey = "";

    if (shouldPublishSchedule) {
      scheduleId = committedScheduleId || (useActiveSchedule ? activeScheduleId : "");
      if (!scheduleId && intentScheduleId) {
        scheduleId = intentScheduleId;
      }
      if (!scheduleId && intentScheduleKey) {
        const [, schedulePart = ""] = intentScheduleKey.split("::");
        scheduleId = ensureString(schedulePart || intentScheduleKey);
      }
      if (!scheduleId && allowPresenceFallback) {
        scheduleId = ensureString(previousPresence?.scheduleId);
      }

      scheduleLabel = committedScheduleLabel || (useActiveSchedule ? activeScheduleLabel : "");
      if (!scheduleLabel && intentScheduleLabel) {
        scheduleLabel = intentScheduleLabel;
      }
      if (!scheduleLabel && allowPresenceFallback) {
        scheduleLabel = ensureString(previousPresence?.scheduleLabel);
      }
      if (!scheduleLabel && scheduleId) {
        scheduleLabel = scheduleId;
      }

      scheduleKey = committedScheduleKey || (useActiveSchedule ? activeScheduleKey : "");
      if (!scheduleKey && intentScheduleKey) {
        scheduleKey = intentScheduleKey;
      }
      if (!scheduleKey && scheduleId && eventId) {
        scheduleKey = buildScheduleKey(eventId, scheduleId);
      }
      if (!scheduleKey && allowPresenceFallback) {
        scheduleKey = ensureString(previousPresence?.scheduleKey);
      }
      if (!scheduleKey && scheduleId) {
        scheduleKey = this.derivePresenceScheduleKey(eventId, { scheduleId, scheduleLabel }, sessionId);
      }
      if (!scheduleKey && scheduleLabel) {
        scheduleKey = this.derivePresenceScheduleKey(
          eventId,
          {
            scheduleId: "",
            scheduleLabel
          },
          sessionId
        );
      }
    }
    const publishEvent = shouldPublishSchedule || options?.publishEvent === true;
    const eventName = publishEvent
      ? String(this.app.state?.activeEventName || (selectionConfirmed ? context.eventName : "") || "").trim()
      : "";
    this.sessionId = sessionId;
    const nextKey = `${eventId}/${sessionId}`;

    if (this.entryKey && this.entryKey !== nextKey) {
      this.clearOperatorPresence();
    }

    const signature = JSON.stringify({
      eventId,
      scheduleId,
      scheduleKey,
      scheduleLabel,
      sessionId
    });
    if (reason !== "heartbeat" && signature === this.lastSignature) {
      this.scheduleOperatorPresenceHeartbeat();
      return;
    }
    this.lastSignature = signature;

    const entryRef = getOperatorPresenceEntryRef(eventId, sessionId);
    this.entryKey = nextKey;
    this.entryRef = entryRef;

    // 完全正規化: eventNameとscheduleLabelは削除（eventIdとscheduleIdから取得可能）
    const payload = {
      sessionId,
      uid,
      email: String(user?.email || "").trim(),
      displayName: String(user?.displayName || "").trim(),
      eventId: publishEvent ? eventId : "",
      scheduleId,
      scheduleKey,
      updatedAt: serverTimestamp(),
      clientTimestamp: Date.now(),
      reason,
      source: "operator"
    };

    set(entryRef, payload).catch(() => {});

    try {
      if (this.disconnectOp) {
        this.disconnectOp.cancel().catch(() => {});
      }
      const disconnectHandle = onDisconnect(entryRef);
      this.disconnectOp = disconnectHandle;
      disconnectHandle.remove().catch(() => {});
    } catch (error) {
      // Ignore disconnect cleanup errors.
    }

    this.app.state.operatorPresenceSelf = {
      ...payload,
      updatedAt: Date.now()
    };

    this.scheduleOperatorPresenceHeartbeat();
    this.app.renderChannelBanner();
    this.app.evaluateScheduleConflict();
  }

  /**
   * 定期的にpresenceを更新するハートビートタイマーを設定します。
   */
  scheduleOperatorPresenceHeartbeat() {
    if (this.heartbeatTimer) {
      return;
    }
    this.heartbeatTimer = setInterval(() => this.touchOperatorPresence(), OPERATOR_PRESENCE_HEARTBEAT_MS);
  }

  /**
   * 現在のpresenceレコードにアクセスし、最終更新時刻をサーバータイムスタンプで更新します。
   * @returns {Promise<void>}
   */
  touchOperatorPresence() {
    if (!this.entryRef || !this.entryKey) {
      this.stopOperatorPresenceHeartbeat();
      return;
    }

    const ensureString = (value) => String(value ?? "").trim();

    const uid = ensureString(this.app.operatorIdentity?.uid || auth.currentUser?.uid || "");
    if (!uid || !this.app.isAuthorized) {
      this.clearOperatorPresence();
      return;
    }

    const selfEntry = this.app.state?.operatorPresenceSelf || null;
    const entryUid = ensureString(selfEntry?.uid);
    if (!selfEntry || !entryUid || entryUid !== uid) {
      this.stopOperatorPresenceHeartbeat();
      this.entryRef = null;
      this.entryKey = "";
      this.lastSignature = "";
      Promise.resolve().then(() =>
        this.syncOperatorPresence("heartbeat-recover", { allowFallback: true })
      );
      return;
    }

    const now = Date.now();
    update(this.entryRef, {
      clientTimestamp: now
    }).catch((error) => {
      const codeText = typeof error?.code === "string" ? error.code.toUpperCase() : "";
      const messageText = typeof error?.message === "string" ? error.message.toLowerCase() : "";
      const permissionDenied =
        codeText === "PERMISSION_DENIED" || messageText.includes("permission_denied");
      if (permissionDenied) {
        this.stopOperatorPresenceHeartbeat();
        this.entryRef = null;
        this.entryKey = "";
        this.lastSignature = "";
        Promise.resolve().then(() =>
          this.syncOperatorPresence("heartbeat-recover", { allowFallback: true })
        );
      }
    });

    if (this.app.state.operatorPresenceSelf) {
      this.app.state.operatorPresenceSelf = {
        ...this.app.state.operatorPresenceSelf,
        clientTimestamp: now
      };
    }
  }

  /**
   * ハートビートタイマーを解除して、追加のpresence更新を停止します。
   */
  stopOperatorPresenceHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /**
   * presenceから自身のエントリを削除し、ローカルに保持している参照も破棄します。
   * @returns {Promise<void>}
   */
  clearOperatorPresence() {
    this.stopOperatorPresenceHeartbeat();
    this.syncQueued = false;
    this.lastSignature = "";
    this.primedEventId = "";
    this.primePromise = null;
    this.primeTargetEventId = "";
    this.primeRequestId += 1;
    const disconnectHandle = this.disconnectOp;
    this.disconnectOp = null;
    if (disconnectHandle && typeof disconnectHandle.cancel === "function") {
      disconnectHandle.cancel().catch(() => {});
    }
    const entryRef = this.entryRef;
    this.entryRef = null;
    const hadKey = !!this.entryKey;
    this.entryKey = "";
    const ensureString = (value) => String(value ?? "").trim();
    const sessionId = ensureString(this.sessionId);
    if (entryRef && hadKey) {
      remove(entryRef).catch(() => {});
    } else {
      const uid = ensureString(this.app.operatorIdentity?.uid || auth.currentUser?.uid || "");
      if (uid) {
        this.purgeOperatorPresenceSessionsForUser(uid, { excludeSessionId: sessionId });
      }
    }
    this.app.state.operatorPresenceSelf = null;
    this.clearOperatorPresenceIntent();
  }

  /**
   * オペレーターpresenceで使用する日程意図をクリアします。
   */
  clearOperatorPresenceIntent() {
    if (!this.app.state) {
      return;
    }
    this.app.state.operatorPresenceIntentId = "";
    this.app.state.operatorPresenceIntentLabel = "";
    this.app.state.operatorPresenceIntentKey = "";
  }

  /**
   * presenceで公開する日程意図を設定します。
   * @param {string} eventId
   * @param {string} scheduleId
   * @param {string} scheduleLabel
   */
  markOperatorPresenceIntent(eventId, scheduleId, scheduleLabel = "") {
    if (!this.app.state) {
      return;
    }
    const normalizedEvent = String(eventId || "").trim();
    const normalizedSchedule = normalizeScheduleId(scheduleId || "");
    const label = String(scheduleLabel || "").trim();
    const scheduleKey = normalizedEvent && normalizedSchedule ? buildScheduleKey(normalizedEvent, normalizedSchedule) : "";
    this.app.state.operatorPresenceIntentId = normalizedSchedule;
    this.app.state.operatorPresenceIntentLabel = label || normalizedSchedule;
    this.app.state.operatorPresenceIntentKey = scheduleKey;
  }
}

