// auth-manager.js: 認証管理とユーザー権限チェックを担当します。
import { auth, signOut } from "../shared/firebase/client.js";
import { questionIntakeEventsRef, questionIntakeSchedulesRef, get } from "../shared/firebase/client.js";
import {
  loadAuthPreflightContext,
  preflightContextMatchesUser
} from "../shared/auth-preflight.js";
import * as Questions from "./questions.js";
import { telopControlsState } from "../../src/operator/telop-controls-state.js";
import { GAS_ACTIONS } from "../shared/gas-actions.js";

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
      // 利用できるアカウントか（users シートに載っているか）は、GAS の ensureAdmin が確かめる。
      // ログイン画面のプリフライトで済んでいれば、ここでは呼ばない
      this.app.setLoaderStep(0, preflight ? "プリフライト結果を確認しています…" : "利用状態を確認しています…");
      this.app.setLoaderStep(1, "必要な設定を確認しています…");

      const shouldEnsureAdmin = !preflight?.admin?.ensuredAt;
      if (shouldEnsureAdmin) {
        this.app.setLoaderStep(2, "必要な権限を同期しています…");
        try {
          await this.app.api.apiPost({ action: GAS_ACTIONS.ENSURE_ADMIN });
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
      this.app.contextManager.applyContextToState();
      this.app.questionSource.setEvent(String(this.app.state?.activeEventId || "").trim());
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
      // ルビ辞書と操作ログは、パネルを開いたときに読む（setDictionaryPanelActive・setLogsPanelActive）。
      // ログインの前から開いていれば、ここで読む
      this.app.finishLoaderSteps("準備完了");
      this.app.hideLoader();
      this.app.setDictionaryPanelActive(!this.app.dom.dictionaryPanel?.hidden);
      this.app.setLogsPanelActive(!this.app.dom.logsPanel?.hidden);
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
      this.app.presenceManager.stopSubscription();
      this.app.contextManager.resetPageContextSelection();
      this.app.contextManager.applyContextToState();
      Questions.updateScheduleContext(this.app, { selectionConfirmed: false });
      this.app.uiRenderer.renderChannelBanner();
      this.app.channelManager.evaluateScheduleConflict();
    }
    if (this.app.pendingExternalContext) {
      const pendingContext = this.app.pendingExternalContext;
      this.app.pendingExternalContext = null;
      this.app.contextManager.setExternalContext(pendingContext);
    }
    this.app.applyPreferredSubTab();
  }

  /**
   * ログアウト状態のUIを表示します。
   */
  showLoggedOutState() {
    if (this.app.redirectingToIndex) {
      return;
    }
    this.app.isAuthorized = false;
    this.app.operatorIdentity = { uid: "", email: "", displayName: "" };
    this.app.dictionaryLoaded = false;
    this.app.setDictionaryPanelActive(false);
    this.app.setLogsPanelActive(false);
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

