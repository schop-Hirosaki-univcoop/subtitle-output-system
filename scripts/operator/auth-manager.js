// auth-manager.js: 認証管理とユーザー権限チェックを担当します。
import { auth, signOut } from "./firebase.js";
import { questionIntakeEventsRef, questionIntakeSchedulesRef, get, glIntakeEventsRef, getGlApplicationsRef } from "./firebase.js";
import {
  loadAuthPreflightContext,
  preflightContextMatchesUser
} from "../shared/auth-preflight.js";
import * as Questions from "./questions.js";
import { telopControlsState } from "../../src/operator/telop-controls-state.js";

/**
 * 認証管理クラス
 * Firebase認証とユーザー権限チェックを管理します。
 */
export class AuthManager {
  constructor(app) {
    this.app = app;
  }

  /**
   * ログアウトします。
   */
  async logout() {
    try {
      await signOut(auth);
    } catch (error) {
      // Ignore logout errors; UI state will refresh on auth callbacks.
    }
    this.app.preflightContext = null;
    this.app.hideLoader();
  }

  /**
   * プリフライトコンテキストをユーザー用に読み込みます。
   * @param {import("firebase/auth").User} user
   * @returns {object|null}
   */
  loadPreflightContextForUser(user) {
    if (!user) {
      return null;
    }
    const context = loadAuthPreflightContext();
    if (!context) {
      return null;
    }
    if (!preflightContextMatchesUser(context, user)) {
      return null;
    }
    return context;
  }

  /**
   * 認証状態の変化を処理します。
   * @param {import("firebase/auth").User|null} user
   */
  async handleAuthState(user) {
    if (!user) {
      this.app.preflightContext = null;
      this.showLoggedOutState();
      return;
    }
    this.app.preflightContext = this.loadPreflightContextForUser(user);
    const preflight = this.app.preflightContext;
    try {
      this.app.showLoader("利用準備を確認しています…");
      const loginEmail = String(user.email || "").trim().toLowerCase();
      if (!preflight) {
        this.app.setLoaderStep(0, "利用状態を確認しています…");
        const result = await this.app.api.apiPost({ action: "fetchSheet", sheet: "users" });
        this.app.setLoaderStep(1, "必要な設定を確認しています…");
        if (!result.success || !result.data) {
          throw new Error("ユーザー権限の確認に失敗しました。");
        }
        const authorizedUsers = result.data
          .map((item) => String(item["メールアドレス"] || "").trim().toLowerCase())
          .filter(Boolean);
        if (!authorizedUsers.includes(loginEmail)) {
          this.app.toast("あなたのアカウントはこのシステムへのアクセスが許可されていません。", "error");
          await this.logout();
          this.app.hideLoader();
          return;
        }
      } else {
        this.app.setLoaderStep(0, "プリフライト結果を確認しています…");
        this.app.setLoaderStep(1, "権限キャッシュを適用しています…");
      }

      const shouldEnsureAdmin = !preflight?.admin?.ensuredAt;
      if (shouldEnsureAdmin) {
        this.app.setLoaderStep(2, "必要な権限を同期しています…");
        try {
          await this.app.api.apiPost({ action: "ensureAdmin" });
        } catch (error) {
          const rawMessage = error instanceof Error ? error.message : String(error || "");
          let message = "管理者権限の同期に失敗しました。時間をおいて再度お試しください。";
          if (/not in users sheet/i.test(rawMessage) || /Forbidden: not in users sheet/i.test(rawMessage)) {
            message = "あなたのアカウントはこのシステムへのアクセスが許可されていません。";
            this.app.toast(message, "error");
            await this.logout();
            this.app.hideLoader();
            return;
          }
          // 技術的なエラー（ネットワークエラーなど）の場合も処理を中断
          throw new Error(message);
        }
      } else {
        this.app.setLoaderStep(2, "管理者権限を適用しています…");
      }

      await this.renderLoggedInUi(user);
      this.app.setLoaderStep(3, "初期データを準備しています…");
      this.app.updateLoader("初期データを準備しています…");
      // 質問は、選んでいるイベントの分だけを購読で読む（startQuestionsStream）。ここで全件は読まない
      this.app.setLoaderStep(4, "リアルタイム購読を開始しています…");
      this.app.updateLoader("データ同期中…");
      // questionStatusはイベントごとに分離されているため、初期ロード時は取得しない
      // リアルタイム購読で取得する（startQuestionStatusStream）
      const [eventsSnapshot, schedulesSnapshot] = await Promise.all([
        get(questionIntakeEventsRef),
        get(questionIntakeSchedulesRef)
      ]);
      this.app.eventsBranch = eventsSnapshot.val() || {};
      this.app.schedulesBranch = schedulesSnapshot.val() || {};
      // questionStatusはstartQuestionStatusStreamで取得するため、ここでは空にする
      this.app.setQuestionStatusEvent(null);
      this.app.rebuildScheduleMetadata();
      this.app.applyContextToState();
      this.app.startQuestionsStream();
      this.app.startQuestionStatusStream();
      this.app.startScheduleMetadataStreams();
      // 辞書は購読の最初の結果で読む（以前は同じ辞書を get でも読んでいた。再読み込みのボタンは fetchDictionary）
      this.app.startDictionaryListener();
      this.app.startPickupListener();
      this.app.startSideTelopListener();
      // 初期化時にchannelAssignmentをクリアして、古い割り当て情報が表示されないようにする
      if (this.app.state) {
        this.app.state.channelAssignment = null;
      }
      this.app.displayMonitor.startSessions();
      this.app.displayMonitor.startPresence();
      // 操作ログは、開いたときに取る（toggleLogsDrawer）
      this.app.finishLoaderSteps("準備完了");
      this.app.hideLoader();
      this.app.toggleDictionaryDrawer(!!this.app.preferredDictionaryOpen, false);
      this.app.toggleLogsDrawer(!!this.app.preferredLogsOpen, false);
      this.app.toast(`ようこそ、${user.displayName || ""}さん`, "success");
      this.app.startLogsUpdateMonitor();
      this.app.resolveEmbedReady();
    } catch (error) {
      this.app.toast("ユーザー権限の確認中にエラーが発生しました。", "error");
      await this.logout();
      this.app.hideLoader();
    }
  }

  /**
   * 現在のユーザーが内部スタッフに登録されているかチェックし、未登録の場合はモーダルを表示します。
   * @param {import("firebase/auth").User} user
   */
  async checkInternalStaffRegistration(user) {
    try {
      const userEmail = String(user?.email || "").trim().toLowerCase();
      if (!userEmail) {
        return;
      }

      // すべてのイベントを取得
      const eventsSnapshot = await get(glIntakeEventsRef);
      const events = eventsSnapshot.val() || {};
      const eventIds = Object.keys(events).filter((id) => id && String(id).trim());

      if (eventIds.length === 0) {
        // イベントが存在しない場合はスキップ
        return;
      }

      // 各イベントの内部スタッフリストをチェック
      let isRegistered = false;
      for (const eventId of eventIds) {
        try {
          const applicationsRef = getGlApplicationsRef(eventId);
          const applicationsSnapshot = await get(applicationsRef);
          const applications = applicationsSnapshot.val() || {};
          
          // 内部スタッフ（sourceType: "internal"）でメールアドレスが一致するものを探す
          const found = Object.values(applications).some((app) => {
            if (!app || typeof app !== "object") return false;
            const appEmail = String(app.email || "").trim().toLowerCase();
            const sourceType = String(app.sourceType || "").trim();
            return sourceType === "internal" && appEmail === userEmail;
          });

          if (found) {
            isRegistered = true;
            break;
          }
        } catch (error) {
          // 個別のイベントチェックでエラーが発生しても続行
          console.warn(`Failed to check internal staff for event ${eventId}:`, error);
        }
      }

      // 未登録の場合はモーダルを表示
      if (!isRegistered) {
        // EventAdminAppにアクセス（operator.htmlはeventsページに埋め込まれている）
        const eventAdminApp = typeof window !== "undefined" ? window.eventAdminApp : null;
        if (eventAdminApp && typeof eventAdminApp.showInternalStaffRegistrationModal === "function") {
          // 次のイベントループで実行して、EventAdminAppの初期化が完了していることを確認
          // requestAnimationFrameを使用してDOMの準備が完了してから実行
          requestAnimationFrame(() => {
            if (eventAdminApp && typeof eventAdminApp.showInternalStaffRegistrationModal === "function") {
              eventAdminApp.showInternalStaffRegistrationModal(user, eventIds).catch((error) => {
                console.warn("Failed to show internal staff registration modal:", error);
              });
            }
          });
        }
      }
    } catch (error) {
      // 内部スタッフ登録チェックでエラーが発生してもログイン処理は続行
      console.warn("Failed to check internal staff registration:", error);
    }
  }

  /**
   * ログイン済みユーザー向けにUIを初期化し、必要な購読を開始します。
   * @param {import("firebase/auth").User} user
   * @returns {Promise<void>}
   */
  async renderLoggedInUi(user) {
    const previousUid = String(this.app.operatorIdentity?.uid || "").trim();
    const nextUid = String(user?.uid || "").trim();
    const wasAuthorized = this.app.isAuthorized === true;
    this.app.redirectingToIndex = false;
    this.app.operatorIdentity = {
      uid: nextUid,
      email: String(user?.email || "").trim(),
      displayName: String(user?.displayName || "").trim()
    };
    if (this.app.dom.mainContainer) {
      this.app.dom.mainContainer.style.display = "";
      this.app.dom.mainContainer.hidden = false;
    }
    telopControlsState.shown = true;
    const userChanged = !wasAuthorized || !previousUid || previousUid !== nextUid;
    this.app.isAuthorized = true;
    if (userChanged) {
      this.app.stopOperatorPresenceHeartbeat();
      this.app.operatorPresenceSyncQueued = false;
      this.app.operatorPresenceEntryKey = "";
      this.app.operatorPresenceEntryRef = null;
      this.app.operatorPresenceLastSignature = "";
      this.app.operatorPresenceSessionId = this.app.generatePresenceSessionId();
      this.app.operatorPresencePrimedEventId = "";
      this.app.operatorPresencePrimePromise = null;
      this.app.operatorPresencePrimeTargetEventId = "";
      await this.app.purgeOperatorPresenceSessionsForUser(nextUid, {
        excludeSessionId: String(this.app.operatorPresenceSessionId || "")
      });
      if (this.app.state) {
        this.app.state.operatorPresenceEventId = "";
        this.app.state.operatorPresenceByUser = new Map();
        this.app.state.operatorPresenceSelf = null;
      }
      this.app.resetPageContextSelection();
      this.app.applyContextToState();
      if (typeof this.app.clearOperatorPresenceIntent === "function") {
        this.app.clearOperatorPresenceIntent();
      }
      Questions.updateScheduleContext(this.app, {
        syncPresence: false,
        trackIntent: false,
        presenceReason: "context-reset",
        selectionConfirmed: false,
        presenceOptions: {
          allowFallback: false,
          publishSchedule: false,
          publishEvent: false,
          useActiveSchedule: false
        }
      });
      this.app.renderChannelBanner();
      this.app.evaluateScheduleConflict();
    }
    if (this.app.pendingExternalContext) {
      const pendingContext = this.app.pendingExternalContext;
      this.app.pendingExternalContext = null;
      this.app.setExternalContext(pendingContext);
    }
    this.app.applyPreferredSubTab();
    const context = this.app.pageContext || {};
    const contextConfirmed = context.selectionConfirmed === true;
    const activeEventId = String(
      this.app.state?.activeEventId || (contextConfirmed ? context.eventId : "") || ""
    ).trim();
    if (this.app.operatorPresencePrimedEventId && this.app.operatorPresencePrimedEventId !== activeEventId) {
      this.app.operatorPresencePrimedEventId = "";
    }
    this.app.primeOperatorPresenceSession(activeEventId).finally(() => this.app.syncOperatorPresence());
  }

  /**
   * ログアウト状態のUIを表示します。
   */
  showLoggedOutState() {
    if (this.app.redirectingToIndex) {
      return;
    }
    const ensureString = (value) => String(value ?? "").trim();
    const previousUid = ensureString(this.app.operatorIdentity?.uid || auth.currentUser?.uid || "");
    const sessionId = ensureString(this.app.operatorPresenceSessionId);
    if (previousUid) {
      this.app.purgeOperatorPresenceSessionsForUser(previousUid, { excludeSessionId: sessionId });
    }
    this.app.isAuthorized = false;
    this.app.operatorIdentity = { uid: "", email: "", displayName: "" };
    this.app.dictionaryLoaded = false;
    this.app.toggleDictionaryDrawer(false, false);
    this.app.toggleLogsDrawer(false, false);
    this.app.cleanupRealtime();
    // オペレーター画面はいつも events の画面に埋め込まれていて、ログインは events 側が受け持つ
    this.app.showLoader("サインイン状態を確認しています…");
    this.app.closeEditDialog();
    if (this.app.dom.mainContainer) {
      this.app.dom.mainContainer.style.display = "none";
    }
    telopControlsState.shown = false;
  }
}

