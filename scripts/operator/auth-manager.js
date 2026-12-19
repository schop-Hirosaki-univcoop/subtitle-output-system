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
import * as Dictionary from "./panels/dictionary-panel.js";
import * as Logs from "./panels/logs-panel.js";
import * as Pickup from "./panels/pickup-panel.js";
import * as SideTelop from "./panels/side-telop-panel.js";
import * as UIHelpers from "./ui-helpers.js";
import { operatorContext } from "../../src/events/operator-embed.js";
import { questionSources } from "../../src/operator/operator-state.js";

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
    UIHelpers.hideLoader(this.app);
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
      UIHelpers.showLoader(this.app, "利用準備を確認しています…");
      // 利用できるアカウントか（users シートに載っているか）は、GAS の ensureAdmin が確かめる。
      // ログイン画面のプリフライトで済んでいれば、ここでは呼ばない
      UIHelpers.setLoaderStep(this.app, 0, preflight ? "プリフライト結果を確認しています…" : "利用状態を確認しています…");
      UIHelpers.setLoaderStep(this.app, 1, "必要な設定を確認しています…");

      const shouldEnsureAdmin = !preflight?.admin?.ensuredAt;
      if (shouldEnsureAdmin) {
        UIHelpers.setLoaderStep(this.app, 2, "必要な権限を同期しています…");
        try {
          await this.app.api.apiPost({ action: GAS_ACTIONS.ENSURE_ADMIN });
        } catch (error) {
          const rawMessage = error instanceof Error ? error.message : String(error || "");
          let message = "管理者権限の同期に失敗しました。時間をおいて再度お試しください。";
          if (/not in users sheet/i.test(rawMessage) || /Forbidden: not in users sheet/i.test(rawMessage)) {
            message = "あなたのアカウントはこのシステムへのアクセスが許可されていません。";
            this.app.toast(message, "error");
            await this.logout();
            UIHelpers.hideLoader(this.app);
            return;
          }
          // 技術的なエラー（ネットワークエラーなど）の場合も処理を中断
          throw new Error(message);
        }
      } else {
        UIHelpers.setLoaderStep(this.app, 2, "管理者権限を適用しています…");
      }

      await this.renderLoggedInUi(user);
      UIHelpers.setLoaderStep(this.app, 3, "初期データを準備しています…");
      UIHelpers.updateLoader(this.app, "初期データを準備しています…");
      // 質問は、選んでいるイベントの分だけを購読で読む（startQuestionsStream）。ここで全件は読まない
      UIHelpers.setLoaderStep(this.app, 4, "リアルタイム購読を開始しています…");
      UIHelpers.updateLoader(this.app, "データ同期中…");
      // questionStatusはイベントごとに分離されているため、初期ロード時は取得しない
      // リアルタイム購読で取得する（startQuestionStatusStream）
      const [eventsSnapshot, schedulesSnapshot] = await Promise.all([
        get(questionIntakeEventsRef),
        get(questionIntakeSchedulesRef)
      ]);
      questionSources.eventsBranch = eventsSnapshot.val() || {};
      questionSources.schedulesBranch = schedulesSnapshot.val() || {};
      // questionStatusはstartQuestionStatusStreamで取得するため、ここでは空にする
      questionSources.statusEvent = null;
      this.app.contextManager.applyContextToState();
      this.app.questionSource.setEvent((this.app.state?.activeEventId || ""));
      this.app.startQuestionStatusStream();
      this.app.startScheduleMetadataStreams();
      // 辞書は購読の最初の結果で読む（以前は同じ辞書を get でも読んでいた。再読み込みのボタンは fetchDictionary）
      Dictionary.startDictionaryListener(this.app);
      Pickup.startPickupListener(this.app);
      SideTelop.startSideTelopListener(this.app);
      // 初期化時にchannelAssignmentをクリアして、古い割り当て情報が表示されないようにする
      if (this.app.state) {
        this.app.state.channelAssignment = null;
      }
      this.app.displayMonitor.startSessions();
      this.app.displayMonitor.startPresence();
      // ルビ辞書と操作ログは、パネルを開いたときに読む（setDictionaryPanelActive・setLogsPanelActive）。
      // ログインの前から開いていれば、ここで読む
      UIHelpers.finishLoaderSteps(this.app, "準備完了");
      UIHelpers.hideLoader(this.app);
      Dictionary.setDictionaryPanelActive(this.app, !this.app.dom.dictionaryPanel?.hidden);
      Logs.setLogsPanelActive(this.app, !this.app.dom.logsPanel?.hidden);
      this.app.toast(`ようこそ、${user.displayName || ""}さん`, "success");
      Logs.startLogsUpdateMonitor(this.app);
      this.app.resolveEmbedReady();
    } catch (error) {
      this.app.toast("ユーザー権限の確認中にエラーが発生しました。", "error");
      await this.logout();
      UIHelpers.hideLoader(this.app);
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
    if (this.app.dom.mainContainer) this.app.dom.mainContainer.hidden = false;
    telopControlsState.shown = true;
    const userChanged = !wasAuthorized || !previousUid || previousUid !== nextUid;
    this.app.isAuthorized = true;
    if (userChanged) {
      this.app.presenceManager.stopSubscription();
      this.app.contextManager.resetPageContextSelection();
      this.app.contextManager.applyContextToState();
      Questions.updateScheduleContext(this.app, { selectionConfirmed: false });
      this.app.channelManager.evaluateScheduleConflict();
    }
    // events の画面でいま選んでいるものを入れる（ログインの準備が済むまでは入れていない）
    this.app.contextManager.applyEventsContext(operatorContext.value);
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
    Dictionary.setDictionaryPanelActive(this.app, false);
    Logs.setLogsPanelActive(this.app, false);
    this.app.cleanupRealtime();
    // オペレーター画面はいつも events の画面に埋め込まれていて、ログインは events 側が受け持つ
    UIHelpers.showLoader(this.app, "サインイン状態を確認しています…");
    UIHelpers.closeEditDialog(this.app);
    if (this.app.dom.mainContainer) this.app.dom.mainContainer.hidden = true;
    telopControlsState.shown = false;
  }
}

