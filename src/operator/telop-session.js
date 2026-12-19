// telop-session.js: テロップ操作のログインとログアウトです。
// ログインしたら：GAS で利用できるアカウントかを確かめ（ログイン画面で済んでいれば省く）、events の画面で選んでいるものを入れ、購読を始める。
// ログアウトしたら：購読を止め、状態を初めに戻す。
import { operatorState, operatorSession, questionSources, resetOperatorState } from "./operator-state.js";
import { telopControlsState } from "./telop-controls-state.js";
import { setAllChecked } from "./question-list-state.js";
import { showToast } from "./toast-state.js";
import { showTelopLoader, updateTelopLoader, hideTelopLoader } from "./loader-state.js";
import { startLogs, stopLogs } from "./logs.js";
import { resetPickup } from "./pickup.js";
import { closeQuestionEdit } from "./question-edit.js";
import { followQuestionEvent, startQuestionStatusStream, startQuestionIntake, stopQuestionStreams } from "./question-streams.js";
import { startDisplaySessions, startDisplayPresence, stopDisplayMonitor } from "./display-monitor.js";
import { stopRenderMonitor } from "./render-monitor.js";
import { stopOperatorPresence } from "./operator-presence.js";
import { evaluateScheduleConflict } from "./display-lock.js";
import {
  applyContextToState,
  resetPageContextSelection,
  applyEventsContext,
  updateScheduleContext,
  applyPreferredSubTab
} from "./telop-context.js";
import { operatorContext } from "../events/operator-embed.js";
import { gasApi } from "../services/gas-api.js";
import { auth, signOut } from "../../scripts/shared/firebase/client.js";
import { loadAuthPreflightContext, preflightContextMatchesUser } from "../../scripts/shared/auth-preflight.js";
import { GAS_ACTIONS } from "../../scripts/shared/gas-actions.js";

/** ログインの準備が済むのを待っている人（events の画面の waitUntilReady） */
let readyWaiters = [];

/** ログインの準備が済むまで待ちます（済んでいればすぐ） */
export function waitUntilReady() {
  if (operatorSession.isAuthorized) return Promise.resolve();
  return new Promise((resolve) => readyWaiters.push(resolve));
}

function resolveReady() {
  const waiters = readyWaiters;
  readyWaiters = [];
  waiters.forEach((resolve) => resolve());
}

/** ログイン画面の確かめた結果（同じ人のときだけ使う） */
function loadPreflightContextForUser(user) {
  const context = user ? loadAuthPreflightContext() : null;
  return context && preflightContextMatchesUser(context, user) ? context : null;
}

async function logout() {
  try {
    await signOut(auth);
  } catch {
    // 画面はログインの状態の知らせで切り替わる
  }
  hideTelopLoader();
}

/** 利用できるアカウントかを GAS で確かめます（使えなければログアウトして false） */
async function ensureAdmin() {
  try {
    await gasApi.apiPost({ action: GAS_ACTIONS.ENSURE_ADMIN });
    return true;
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error || "");
    if (/not in users sheet/i.test(rawMessage)) {
      showToast("あなたのアカウントはこのシステムへのアクセスが許可されていません。", "error");
      await logout();
      return false;
    }
    // ネットワークの失敗なども、ここで止める
    throw new Error("管理者権限の同期に失敗しました。時間をおいて再度お試しください。");
  }
}

/** ログインした人を入れ、events の画面で選んでいるものを入れます（人が変わったら、前の選択を消す） */
function renderLoggedInUi(user) {
  const previousUid = String(operatorSession.operatorIdentity?.uid || "").trim();
  const nextUid = String(user?.uid || "").trim();
  const userChanged = operatorSession.isAuthorized !== true || !previousUid || previousUid !== nextUid;
  operatorSession.operatorIdentity = {
    uid: nextUid,
    email: String(user?.email || "").trim(),
    displayName: String(user?.displayName || "").trim()
  };
  telopControlsState.shown = true;
  operatorSession.isAuthorized = true;
  if (userChanged) {
    stopOperatorPresence();
    resetPageContextSelection();
    applyContextToState();
    updateScheduleContext({ selectionConfirmed: false });
    evaluateScheduleConflict();
  }
  // events の画面でいま選んでいるものを入れる（ログインの準備が済むまでは入れていない）
  applyEventsContext(operatorContext.value);
  applyPreferredSubTab();
}

/** ログインした：準備をして、購読を始める */
async function handleSignedIn(user) {
  const preflight = loadPreflightContextForUser(user);
  try {
    showTelopLoader("利用準備を確認しています…");
    // 利用できるアカウントか（users シートに載っているか）は、GAS の ensureAdmin が確かめる。ログイン画面で済んでいれば呼ばない
    if (!preflight?.admin?.ensuredAt) {
      updateTelopLoader("必要な権限を同期しています…");
      if (!(await ensureAdmin())) return;
    }
    renderLoggedInUi(user);
    updateTelopLoader("データ同期中…");
    // 質問は、選んでいるイベントの分だけを購読で読む。質問の状態もイベントごとに購読する
    await startQuestionIntake();
    questionSources.statusEvent = null;
    applyContextToState();
    followQuestionEvent();
    startQuestionStatusStream();
    // 古い割り当てを出さない
    operatorState.channelAssignment = null;
    startDisplaySessions();
    startDisplayPresence();
    hideTelopLoader();
    showToast(`ようこそ、${user.displayName || ""}さん`, "success");
    // 操作ログの更新の見張りを始める（パネルを開いていれば、ここでログを取る）
    startLogs();
    resolveReady();
  } catch (error) {
    console.error("テロップ操作の準備に失敗しました", error);
    showToast("ユーザー権限の確認中にエラーが発生しました。", "error");
    await logout();
  }
}

/** 購読を止め、状態を初めに戻します */
function cleanupRealtime() {
  stopQuestionStreams();
  stopDisplayMonitor();
  stopRenderMonitor();
  stopOperatorPresence();
  resetOperatorState();
  resetPageContextSelection();
  applyContextToState();
  // 帯の絞り込みと全選択を、初めの状態に戻す
  telopControlsState.subTab = "all";
  telopControlsState.genre = "";
  setAllChecked(false);
  // 操作ログの見張りを止め、取ったログを空にする
  stopLogs();
  // Pick Up の選択・絞り込み・ダイアログを初めに戻す（一覧は購読のデータから求めるので、上で空になっている）
  resetPickup();
  updateScheduleContext({ onlyIfChanged: true });
}

/** ログアウトした（または、まだログインしていない） */
export function showLoggedOutState() {
  operatorSession.isAuthorized = false;
  operatorSession.operatorIdentity = { uid: "", email: "", displayName: "" };
  cleanupRealtime();
  // テロップ操作はいつも events の画面に埋め込まれていて、ログインは events 側が受け持つ
  showTelopLoader("サインイン状態を確認しています…");
  closeQuestionEdit();
  telopControlsState.shown = false;
}

/**
 * ログインの状態が変わったとき（Firebase の onAuthStateChanged）。
 * @param {import("firebase/auth").User | null} user
 */
export function handleAuthState(user) {
  if (!user) {
    showLoggedOutState();
    return;
  }
  void handleSignedIn(user);
}
