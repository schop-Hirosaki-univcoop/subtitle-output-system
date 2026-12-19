// auth-state.js: events の画面のログインの状態です。書き換えるのは src/services/events-auth.js だけ。
import { reactive, markRaw } from "vue";

export const authState = reactive({
  /** ログインしている人（Firebase の User。中は見張らない）。いなければ null */
  user: null,
  /** 「復元」（DB 全体の上書き）ができる人か。GAS の SUPER_ADMIN_EMAILS に載っている人だけ */
  isSuperAdmin: false,
  /** ログアウトしている途中か */
  signingOut: false,
  /**
   * 管理者の確認（ensureAdmin）が済んだか。チャットはオペレーター（admins）だけが読めるので、これが済んでから購読する（B17）。
   * 確認が一時的に失敗しただけでも、以前のログインで管理者になっていれば読めるので、続けるときは済んだことにする
   */
  ready: false
});

/** 管理者の確認が済んだ（チャットなどの購読を始めてよい） */
export function markSessionReady() {
  if (authState.user) authState.ready = true;
}

/** @param {import("firebase/auth").User | null} user */
export function setAuthUser(user) {
  const changed = authState.user !== (user || null);
  authState.user = user ? markRaw(user) : null;
  if (changed) {
    authState.ready = false;
  }
  if (!user) {
    authState.isSuperAdmin = false;
  }
}

/**
 * ヘッダーに出す「ログインしている人」の文。名前とメールの両方があれば「名前 (メール)」
 * @param {{ displayName?: string | null, email?: string | null } | null} user
 */
export function formatUserLabel(user) {
  if (!user) return "";
  const displayName = String(user.displayName || "").trim();
  const email = String(user.email || "").trim();
  return displayName && email ? `${displayName} (${email})` : displayName || email;
}
