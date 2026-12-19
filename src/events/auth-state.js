// auth-state.js: events の画面のログインの状態です。書き換えるのは src/services/events-auth.js だけ。
import { reactive, markRaw } from "vue";

export const authState = reactive({
  /** ログインしている人（Firebase の User。中は見張らない）。いなければ null */
  user: null,
  /** 「復元」（DB 全体の上書き）ができる人か。GAS の SUPER_ADMIN_EMAILS に載っている人だけ */
  isSuperAdmin: false,
  /** ログアウトしている途中か */
  signingOut: false
});

/** @param {import("firebase/auth").User | null} user */
export function setAuthUser(user) {
  authState.user = user ? markRaw(user) : null;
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
