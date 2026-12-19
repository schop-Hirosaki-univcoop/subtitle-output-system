// useLoginFlow.js: ログイン画面（LoginPage.vue）のログインの流れです。
// Google のログイン → プリフライト（権限の確認・データの準備）→ 資格情報の保存 → イベント管理画面へ移動、を進め、
// 進み具合（段階・文・エラー）を ref で返します。段階と文の決め方は src/login/login-steps.js。
import { ref, computed, onMounted, onUnmounted } from "vue";
import {
  auth,
  provider,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from "../../scripts/operator/firebase.js";
import { storeAuthTransfer, clearAuthTransfer } from "../../scripts/shared/auth-transfer.js";
import { runAuthPreflight, AuthPreflightError, clearAuthPreflightContext } from "../../scripts/shared/auth-preflight.js";
import { goToEvents } from "../../scripts/shared/routes.js";
import { appendAuthDebugLog, replayAuthDebugLog } from "../../scripts/shared/auth-debug-log.js";
import {
  DEFAULT_STATUS_DETAIL,
  createStatusSteps,
  setStepState,
  failedStepOf,
  loginErrorMessage,
  describePreflightProgress
} from "../login/login-steps.js";

const BUTTON_LABEL = "Googleアカウントでログイン";
const BUSY_LABEL = "サインイン中…";

/** 描き直しを1回待ち、続けて minimumDelay ミリ秒待つ（進み具合を目で追えるように） */
async function waitForVisualUpdate({ minimumDelay = 0 } = {}) {
  await new Promise((resolve) => {
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
  if (minimumDelay > 0) {
    await new Promise((resolve) => setTimeout(resolve, minimumDelay));
  }
}

function isFormField(target) {
  return (
    target instanceof HTMLElement &&
    Boolean(target.closest("input, textarea, select, [role='textbox'], [contenteditable=''], [contenteditable='true']"))
  );
}

export function useLoginFlow() {
  const isBusy = ref(false);
  const errorMessage = ref("");
  const redirecting = ref(false);
  const statusFlowActive = ref(false);
  const statusDetail = ref(DEFAULT_STATUS_DETAIL);
  const statusDetailIsError = ref(false);
  const statusSteps = ref(createStatusSteps());
  let preflightPromise = null;
  let preflightError = null;
  let unsubscribeAuth = null;

  const buttonLabel = computed(() => (isBusy.value ? BUSY_LABEL : BUTTON_LABEL));

  function setStatusDetail(message, { isError = false } = {}) {
    statusDetail.value = message || DEFAULT_STATUS_DETAIL;
    statusDetailIsError.value = isError;
  }

  function activateStep(stepKey, message) {
    setStepState(statusSteps.value, stepKey, "active");
    if (message) setStatusDetail(message);
  }

  function completeStep(stepKey) {
    setStepState(statusSteps.value, stepKey, "complete");
  }

  function startStatusFlow() {
    statusSteps.value = createStatusSteps();
    setStatusDetail(DEFAULT_STATUS_DETAIL);
    statusFlowActive.value = true;
  }

  function markFlowError(message) {
    const step = failedStepOf(statusSteps.value);
    if (step) setStepState(statusSteps.value, step, "error");
    setStatusDetail(message, { isError: true });
    statusFlowActive.value = false;
  }

  function handlePreflightProgress(progress) {
    const result = describePreflightProgress(progress);
    if (!result) return;
    setStepState(statusSteps.value, result.stepKey, result.state);
    if (result.message) {
      setStatusDetail(result.message, { isError: Boolean(result.isError) });
    }
  }

  function storeCredential(credential) {
    if (credential && (credential.idToken || credential.accessToken)) {
      appendAuthDebugLog("login:store-credential", {
        hasIdToken: Boolean(credential.idToken),
        hasAccessToken: Boolean(credential.accessToken)
      });
      storeAuthTransfer({
        providerId: credential.providerId || GoogleAuthProvider.PROVIDER_ID,
        signInMethod: credential.signInMethod || "",
        idToken: credential.idToken || "",
        accessToken: credential.accessToken || ""
      });
    } else {
      appendAuthDebugLog("login:store-credential:missing-token", null, { level: "warn" });
      clearAuthTransfer();
    }
  }

  async function handlePreflightFailure(error) {
    appendAuthDebugLog("login:preflight:failure", { code: error.code, message: error.message }, { level: "error" });
    if (error.code === "NOT_IN_USER_SHEET" || error.code === "ENSURE_ADMIN_FAILED") {
      try {
        await signOut(auth);
      } catch (signOutError) {
        console.warn("Failed to sign out after preflight error", signOutError);
        appendAuthDebugLog("login:preflight:signout-error", { message: signOutError?.message || null }, { level: "warn" });
      }
    }
  }

  async function performLogin() {
    isBusy.value = true;
    errorMessage.value = "";
    preflightError = null;
    startStatusFlow();
    appendAuthDebugLog("login:perform-login:start");

    const loginFlow = (async () => {
      activateStep("popup", "Googleアカウントの認証を開始しています…");
      const result = await signInWithPopup(auth, provider);
      appendAuthDebugLog("login:popup-success", {
        uid: result?.user?.uid || null,
        email: result?.user?.email || null,
        providerId: result?.providerId || null
      });
      completeStep("popup");
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const context = await runAuthPreflight({ auth, credential, onProgress: handlePreflightProgress });
      appendAuthDebugLog("login:preflight:success", {
        adminSheetHash: context?.admin?.sheetHash || null,
        questionCount: context?.mirror?.questionCount ?? null
      });
      activateStep("transfer", "資格情報を保存しています…");
      await waitForVisualUpdate({ minimumDelay: 120 });
      storeCredential(credential);
      completeStep("transfer");
      await waitForVisualUpdate({ minimumDelay: 160 });
      setStatusDetail("ログイン情報を保存しました。アカウント状態を確認しています…");
      return context;
    })();

    preflightPromise = loginFlow;
    try {
      await loginFlow;
      appendAuthDebugLog("login:perform-login:completed");
    } catch (error) {
      console.error("Login failed:", error);
      appendAuthDebugLog(
        "login:perform-login:error",
        { code: error?.code || null, message: error?.message || null },
        { level: "error" }
      );
      preflightError = error;
      clearAuthTransfer();
      clearAuthPreflightContext();
      const isPreflightError = error instanceof AuthPreflightError;
      if (isPreflightError) {
        await handlePreflightFailure(error);
      }
      const message = loginErrorMessage(error, { isPreflightError, online: navigator.onLine });
      markFlowError(message);
      errorMessage.value = message.trim();
    } finally {
      preflightPromise = null;
      isBusy.value = false;
    }
  }

  /** ログインのボタン（と L キー） */
  function login() {
    if (isBusy.value) {
      appendAuthDebugLog("login:click-ignored", { reason: "button-disabled" }, { level: "warn" });
      return;
    }
    appendAuthDebugLog("login:click");
    performLogin();
  }

  async function handleAuthStateChanged(user) {
    appendAuthDebugLog("login:handle-auth-state", { uid: user?.uid || null });
    if (!user) {
      redirecting.value = false;
      clearAuthTransfer();
      clearAuthPreflightContext();
      preflightError = null;
      appendAuthDebugLog("login:handle-auth-state:cleared");
      return;
    }
    if (redirecting.value) {
      appendAuthDebugLog("login:handle-auth-state:already-redirecting");
      return;
    }
    if (preflightPromise) {
      try {
        await preflightPromise;
      } catch (error) {
        appendAuthDebugLog("login:handle-auth-state:preflight-error", { message: error?.message || null }, { level: "error" });
        return;
      }
    }
    if (preflightError) {
      appendAuthDebugLog(
        "login:handle-auth-state:preflight-error-pending",
        { message: preflightError?.message || null },
        { level: "error" }
      );
      return;
    }
    if (redirecting.value) return;
    redirecting.value = true;
    appendAuthDebugLog("login:redirect-to-events", { uid: user?.uid || null });
    if (statusFlowActive.value) {
      activateStep("redirect", "イベント管理画面へ移動しています…");
      await waitForVisualUpdate({ minimumDelay: 200 });
      completeStep("redirect");
      await waitForVisualUpdate({ minimumDelay: 140 });
      statusFlowActive.value = false;
    }
    goToEvents();
  }

  // L キーでログイン（入力欄にいるとき・修飾キーを押しているときは何もしない）
  function handleKeydown(event) {
    if (isFormField(event.target) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if ((event.key === "l" || event.key === "L") && !isBusy.value) {
      event.preventDefault();
      login();
    }
  }

  onMounted(() => {
    replayAuthDebugLog({ label: "[auth-debug] existing log (login)", clear: false });
    appendAuthDebugLog("login:init", { hasCurrentUser: Boolean(auth?.currentUser) });
    document.addEventListener("keydown", handleKeydown);
    appendAuthDebugLog("login:observe-auth-state");
    unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      appendAuthDebugLog("login:on-auth-state", { uid: user?.uid || null, email: user?.email || null });
      handleAuthStateChanged(user);
    });
    appendAuthDebugLog("login:button-bound");
  });

  onUnmounted(() => {
    unsubscribeAuth?.();
    document.removeEventListener("keydown", handleKeydown);
  });

  return { isBusy, errorMessage, buttonLabel, statusSteps, statusDetail, statusDetailIsError, login };
}
