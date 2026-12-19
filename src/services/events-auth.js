// events-auth.js: events の画面のログイン（Firebase Auth と GAS の管理者の確認）です。届いた値は src/events/auth-state.js に入れる。
// - ログイン画面から来たときは、引き継いだ資格情報でログインし直す（このページは別の Auth の状態を持つため）
// - 引き継ぎが無く、しばらく待ってもログインしていなければ、ログイン画面へ戻す
import { auth, signOut, signInWithCredential, onAuthStateChanged, GoogleAuthProvider } from "../../scripts/shared/firebase/client.js";
import { consumeAuthTransfer } from "../../scripts/shared/auth-transfer.js";
import { loadAuthPreflightContext, preflightContextMatchesUser } from "../../scripts/shared/auth-preflight.js";
import { appendAuthDebugLog } from "../../scripts/shared/auth-debug-log.js";
import { GAS_ACTIONS } from "../../scripts/shared/gas-actions.js";
import { authState, setAuthUser } from "../events/auth-state.js";
import { pickResumeCredential, adminAccessErrorMessage } from "../lib/auth-session.js";

/** 引き継ぎでログインし直すのを待つ長さ。これを過ぎてもログインしていなければ、ログイン画面へ戻す */
const RESUME_GRACE_MS = 4_000;

/** 引き継いだ資格情報でログインし直します。できたら true */
async function resumeFromTransfer() {
  appendAuthDebugLog("events:auth-resume:start");
  const credential = pickResumeCredential(consumeAuthTransfer(), loadAuthPreflightContext(), GoogleAuthProvider.PROVIDER_ID);
  if (!credential) {
    appendAuthDebugLog("events:auth-resume:invalid-payload", null, { level: "warn" });
    return false;
  }
  if (credential.providerId !== GoogleAuthProvider.PROVIDER_ID) {
    appendAuthDebugLog("events:auth-resume:unsupported-provider", { providerId: credential.providerId }, { level: "error" });
    return false;
  }
  try {
    await signInWithCredential(
      auth,
      GoogleAuthProvider.credential(credential.idToken || undefined, credential.accessToken || undefined)
    );
    appendAuthDebugLog("events:auth-resume:success");
    return true;
  } catch (error) {
    console.error("引き継いだ資格情報でログインできませんでした", error);
    appendAuthDebugLog("events:auth-resume:error", { code: error?.code || null, message: error?.message || null }, { level: "error" });
    return false;
  }
}

/**
 * ログインの見張りを始めます。止める関数を返す。
 * @param {{
 *   onSignedIn: (user: import("firebase/auth").User) => Promise<void> | void,
 *   onSignedOut: (options: { wasSignedIn: boolean }) => void,
 *   onGiveUp: () => void,
 *   onError: (error: unknown) => void
 * }} handlers
 *   onSignedIn：ログインしている（ログインし直したときも）。onSignedOut：ログインしていない。wasSignedIn はこのページで一度ログインしていたか（ログアウトしたとき）
 *   onGiveUp：引き継ぎでもログインできなかった（ログイン画面へ戻す）
 */
export function startEventsAuthSession({ onSignedIn, onSignedOut, onGiveUp, onError }) {
  let seenUser = Boolean(auth.currentUser);
  let resumeAttempted = false;
  let giveUpTimer = 0;
  const cancelGiveUp = () => {
    if (giveUpTimer) {
      clearTimeout(giveUpTimer);
      giveUpTimer = 0;
    }
  };
  setAuthUser(auth.currentUser || null);

  const handle = async (user) => {
    setAuthUser(user);
    if (user) {
      seenUser = true;
      cancelGiveUp();
      await onSignedIn(user);
      return;
    }
    if (seenUser) {
      cancelGiveUp();
      onSignedOut({ wasSignedIn: true });
      return;
    }
    if (!resumeAttempted) {
      resumeAttempted = true;
      if (await resumeFromTransfer()) {
        return;
      }
    }
    if (!giveUpTimer) {
      giveUpTimer = setTimeout(() => {
        giveUpTimer = 0;
        if (!auth.currentUser) {
          appendAuthDebugLog("events:auth-resume:fallback-trigger");
          onGiveUp();
        }
      }, RESUME_GRACE_MS);
    }
    onSignedOut({ wasSignedIn: false });
  };

  const unsubscribe = onAuthStateChanged(auth, (user) => {
    Promise.resolve(handle(user)).catch(onError);
  });
  return () => {
    unsubscribe();
    cancelGiveUp();
  };
}

/**
 * ログインしている人が管理者（users シートに載っている）かを GAS で確かめ、「復元」ができるかを状態に入れます。
 * ログイン画面で確かめた結果（preflight）が同じ人のものなら、それを使う。
 * 載っていなければ、code が EVENT_INDEX_ACCESS_DENIED のエラーを投げる。
 * @param {{ apiPost: (payload: object) => Promise<any> }} api
 * @param {import("firebase/auth").User} user
 */
export async function ensureEventsAdmin(api, user) {
  const context = loadAuthPreflightContext();
  if (context && preflightContextMatchesUser(context, user) && context.admin?.ensuredAt) {
    authState.isSuperAdmin = context.admin.isSuperAdmin === true;
    return;
  }
  try {
    const response = await api.apiPost({ action: GAS_ACTIONS.ENSURE_ADMIN });
    authState.isSuperAdmin = response?.isSuperAdmin === true;
  } catch (error) {
    const err = new Error(adminAccessErrorMessage(error instanceof Error ? error.message : String(error || "")));
    err.code = "EVENT_INDEX_ACCESS_DENIED";
    err.cause = error;
    throw err;
  }
}

/** ログアウトします。失敗したら投げる（ログアウトの途中は authState.signingOut） */
export async function signOutFromEvents() {
  if (authState.signingOut) return;
  authState.signingOut = true;
  try {
    await signOut(auth);
  } finally {
    authState.signingOut = false;
  }
}

/** 権限が無かったときなどに、失敗しても止まらずにログアウトします */
export async function signOutQuietly() {
  try {
    await signOut(auth);
  } catch (error) {
    console.warn("ログアウトできませんでした", error);
  }
}
