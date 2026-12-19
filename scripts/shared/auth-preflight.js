// auth-preflight.js: 認証プリフライト結果の共有とキャッシュ操作をまとめるモジュールです。
import { createApiClient } from "../../src/services/gas-api.js";
import {
  auth as sharedAuth,
  onAuthStateChanged as sharedOnAuthStateChanged
} from "./firebase/client.js";
import { GAS_ACTIONS } from "./gas-actions.js";

const STORAGE_KEY = "sos:authPreflightContext";
const CONTEXT_VERSION = 1;
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;

function safeGetStorage(kind) {
  try {
    if (typeof window === "undefined") return null;
    if (kind === "session") {
      return window.sessionStorage || null;
    }
    if (kind === "local") {
      return window.localStorage || null;
    }
  } catch (error) {
    console.warn(`Storage (${kind}) unavailable`, error);
  }
  return null;
}

function normalizeCredentialPayload(payload = null) {
  if (!payload || typeof payload !== "object") {
    return { providerId: "", signInMethod: "", idToken: "", accessToken: "" };
  }
  return {
    providerId: typeof payload.providerId === "string" ? payload.providerId : "",
    signInMethod: typeof payload.signInMethod === "string" ? payload.signInMethod : "",
    idToken: typeof payload.idToken === "string" ? payload.idToken : "",
    accessToken: typeof payload.accessToken === "string" ? payload.accessToken : ""
  };
}

function parseContext(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    if (parsed.version !== CONTEXT_VERSION) {
      return null;
    }
    return parsed;
  } catch (error) {
    console.warn("Failed to parse auth preflight context", error);
    return null;
  }
}

function readFromStorage(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return parseContext(raw);
  } catch (error) {
    console.warn("Failed to read auth preflight context", error);
    return null;
  }
}

function createProgressReporter(onProgress) {
  if (typeof onProgress !== "function") {
    return () => {};
  }
  return (stage, phase, payload = null) => {
    try {
      onProgress({ stage, phase, payload });
    } catch (error) {
      console.warn("Auth preflight progress listener failed", error);
    }
  };
}

export function clearAuthPreflightContext() {
  ["session", "local"].forEach((kind) => {
    const storage = safeGetStorage(kind);
    if (!storage) return;
    try {
      storage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.warn(`Failed to clear auth preflight context (${kind})`, error);
    }
  });
}

function writeToStorage(storage, serialized) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, serialized);
    return true;
  } catch (error) {
    console.warn("Failed to persist auth preflight context", error);
    return false;
  }
}

function storeAuthPreflightContext(context) {
  if (!context || typeof context !== "object") {
    clearAuthPreflightContext();
    return false;
  }
  const serialized = JSON.stringify(context);
  let success = false;
  success = writeToStorage(safeGetStorage("session"), serialized) || success;
  success = writeToStorage(safeGetStorage("local"), serialized) || success;
  return success;
}

export function loadAuthPreflightContext({ now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  const sources = [safeGetStorage("session"), safeGetStorage("local")];
  for (const storage of sources) {
    const context = readFromStorage(storage);
    if (!context) {
      continue;
    }
    if (!isAuthPreflightContextFresh(context, { now, maxAgeMs })) {
      continue;
    }
    return context;
  }
  return null;
}

export function isAuthPreflightContextFresh(context, { now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  if (!context || typeof context !== "object") return false;
  const checkedAt = Number(context.checkedAt);
  if (!Number.isFinite(checkedAt)) return false;
  return now - checkedAt <= maxAgeMs;
}

export class AuthPreflightError extends Error {
  constructor(message, code, cause) {
    super(message);
    this.name = "AuthPreflightError";
    this.code = code || "UNKNOWN_PREFLIGHT_ERROR";
    if (cause) {
      this.cause = cause;
    }
  }
}

function normalizeEmail(email = "") {
  return String(email || "").trim().toLowerCase();
}

function isNotInUsersSheetError(error) {
  if (!error) return false;
  const message = typeof error.message === "string" ? error.message : String(error || "");
  if (/not in users sheet/i.test(message) || /Forbidden: not in users sheet/i.test(message)) {
    return true;
  }
  if (error.cause) {
    return isNotInUsersSheetError(error.cause);
  }
  return false;
}

async function ensureUser(authInstance, onAuthStateChangedFn) {
  if (authInstance?.currentUser) {
    return authInstance.currentUser;
  }
  return await new Promise((resolve) => {
    const unsubscribe = onAuthStateChangedFn(authInstance, (user) => {
      unsubscribe();
      resolve(user || null);
    });
  });
}

export async function runAuthPreflight({
  auth = sharedAuth,
  onAuthStateChanged = sharedOnAuthStateChanged,
  credential = null,
  apiClientFactory = createApiClient,
  getNow = () => Date.now(),
  onProgress = null
} = {}) {
  const report = createProgressReporter(onProgress);
  const user = await ensureUser(auth, onAuthStateChanged);
  if (!user) {
    throw new AuthPreflightError("サインイン状態を確認できませんでした。", "NOT_SIGNED_IN");
  }

  const api = apiClientFactory(auth, onAuthStateChanged);

  // 利用できるアカウントか（users シートに載っているか）は、GAS の ensureAdmin が確かめる。
  // 載っていれば管理者（admins/{uid}）を付け、載っていなければ「Not in users sheet」で失敗する
  let ensureAdminResponse = null;
  try {
    report("ensureAdmin", "start");
    ensureAdminResponse = await api.apiPost({ action: GAS_ACTIONS.ENSURE_ADMIN });
    report("ensureAdmin", "success");
  } catch (error) {
    report("ensureAdmin", "error", { code: "ENSURE_ADMIN_FAILED", message: error?.message || null });
    if (isNotInUsersSheetError(error)) {
      throw new AuthPreflightError(
        "あなたのアカウントはこのシステムへのアクセスが許可されていません。",
        "NOT_IN_USER_SHEET",
        error
      );
    }
    throw new AuthPreflightError("管理者権限の同期に失敗しました。", "ENSURE_ADMIN_FAILED", error);
  }

  const now = getNow();
  const context = {
    version: CONTEXT_VERSION,
    checkedAt: now,
    uid: user.uid || "",
    email: user.email || "",
    credential: normalizeCredentialPayload(credential),
    admin: {
      ensuredAt: now,
      // 「復元」（DB 全体の上書き）を出してよいか（GAS の SUPER_ADMIN_EMAILS に載っているか）
      isSuperAdmin: ensureAdminResponse?.isSuperAdmin === true
    }
  };

  storeAuthPreflightContext(context);
  return context;
}

export function preflightContextMatchesUser(context, user) {
  if (!context || !user) return false;
  if (context.uid && user.uid && context.uid !== user.uid) {
    return false;
  }
  const normalizedContextEmail = normalizeEmail(context.email);
  const normalizedUserEmail = normalizeEmail(user.email);
  if (normalizedContextEmail && normalizedUserEmail && normalizedContextEmail !== normalizedUserEmail) {
    return false;
  }
  return true;
}
