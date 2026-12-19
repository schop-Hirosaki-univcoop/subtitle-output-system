// auth-session.js: ログインの引き継ぎと権限の失敗を見分ける、Vue にも DOM にも Firebase にも依存しない関数です。

/**
 * ログイン画面から引き継いだ資格情報を選びます。引き継ぎ（auth-transfer）が無ければ、ログインのときの確認（preflight）に残したものを使う。
 * @param {unknown} transfer consumeAuthTransfer() の結果
 * @param {{ credential?: { providerId?: string, signInMethod?: string, idToken?: string, accessToken?: string } } | null} preflightContext
 * @param {string} googleProviderId
 * @returns {{ providerId: string, idToken: string, accessToken: string } | null} 使えるものが無ければ null
 */
export function pickResumeCredential(transfer, preflightContext, googleProviderId) {
  const hasToken = (value) =>
    Boolean(value && typeof value === "object" && (String(value.idToken || "").trim() || String(value.accessToken || "").trim()));
  const source = hasToken(transfer) ? transfer : hasToken(preflightContext?.credential) ? preflightContext.credential : null;
  if (!source) {
    return null;
  }
  return {
    providerId: String(source.providerId || googleProviderId),
    idToken: String(source.idToken || ""),
    accessToken: String(source.accessToken || "")
  };
}

/** 権限が無くて失敗したか（ログアウトして、ログイン画面へ戻す） */
export function isPermissionError(error) {
  if (!error) return false;
  if (error.code === "EVENT_INDEX_ACCESS_DENIED") return true;
  const code = typeof error.code === "string" ? error.code : "";
  if (code.includes("PERMISSION")) return true;
  const message = error instanceof Error ? error.message : String(error || "");
  return /permission/i.test(message) || message.includes("権限");
}

/** 管理者の確認（GAS の ensureAdmin）の失敗を、画面に出す文にします */
export function adminAccessErrorMessage(rawMessage) {
  return /not in users sheet/i.test(String(rawMessage || ""))
    ? "あなたのアカウントにはこのページへのアクセス権限がありません。管理者に確認してください。"
    : "権限の確認に失敗しました。時間をおいて再度お試しください。";
}
