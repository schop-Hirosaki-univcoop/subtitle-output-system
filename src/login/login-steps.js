// login-steps.js: ログイン画面（LoginPage.vue）の進み具合の表示を決めます（Vue も Firebase も使わない）。
// ログインの流れそのもの（Firebase・プリフライト・移動）は src/composables/useLoginFlow.js が受け持つ。

export const DEFAULT_STATUS_DETAIL = "Googleアカウントでログインを開始すると処理の進捗が表示されます。";

export const STATUS_STEPS = Object.freeze([
  { step: "popup", label: "Googleアカウントを確認しています" },
  { step: "preflight-admin", label: "利用できるアカウントか確認しています" },
  { step: "transfer", label: "資格情報を保存しています" },
  { step: "redirect", label: "イベント管理画面へ移動しています" }
]);

const STEP_ICONS = { pending: "•", active: "…", complete: "✔", error: "!" };

/** 段階の一覧（はじめは全部「まだ」） */
export function createStatusSteps() {
  return STATUS_STEPS.map((step) => ({ ...step, state: "pending", icon: STEP_ICONS.pending }));
}

/** 段階の状態を変えます（pending・active・complete・error） */
export function setStepState(steps, stepKey, state) {
  const step = steps.find((item) => item.step === stepKey);
  if (!step) return;
  const next = STEP_ICONS[state] ? state : "pending";
  step.state = next;
  step.icon = STEP_ICONS[next];
}

/** いま進めている段階（無ければ null） */
export function activeStepOf(steps) {
  return steps.find((item) => item.state === "active")?.step || null;
}

/** 失敗したときに印を付ける段階（進めている段階、無ければまだ済んでいない最初の段階、それも無ければ最後） */
export function failedStepOf(steps) {
  return activeStepOf(steps) || steps.find((item) => item.state !== "complete")?.step || steps[steps.length - 1]?.step || null;
}

const ERROR_MESSAGES = {
  "auth/popup-closed-by-user": "ログインウィンドウが閉じられました。もう一度お試しください。",
  "auth/cancelled-popup-request": "別のログイン処理が進行中です。完了してから再試行してください。",
  "auth/popup-blocked": "ポップアップがブロックされました。ブラウザの設定を確認してから再試行してください。"
};

/**
 * ログインに失敗したときに見せる文。
 * @param {{ code?: string, message?: string } | null} error
 * @param {{ isPreflightError?: boolean, online?: boolean }} [options]
 */
export function loginErrorMessage(error, { isPreflightError = false, online = true } = {}) {
  if (isPreflightError) {
    return error?.message || "プリフライト処理に失敗しました。";
  }
  const code = error?.code || "";
  if (code === "auth/network-request-failed") {
    return online
      ? "通信エラーが発生しました。ネットワークを確認して再試行してください。"
      : "ネットワークに接続できません。接続状況を確認してから再試行してください。";
  }
  return ERROR_MESSAGES[code] || "ログインに失敗しました。もう一度お試しください。";
}

const PROGRESS_STEPS = { ensureAdmin: "preflight-admin" };
const START_MESSAGES = { ensureAdmin: "利用できるアカウントか確認しています…" };

/**
 * プリフライトの進み具合（auth-preflight.js の onProgress）から、段階の状態と出す文を決めます。
 * @param {{ stage?: string, phase?: string, payload?: Record<string, unknown> } | null} progress
 * @returns {{ stepKey: string, state: "active" | "complete" | "error", message: string | null, isError?: boolean } | null}
 */
export function describePreflightProgress(progress) {
  if (!progress || typeof progress !== "object") return null;
  const { stage, phase, payload } = progress;
  const stepKey = stage ? PROGRESS_STEPS[stage] : null;
  if (!stepKey) return null;
  if (phase === "start") {
    return { stepKey, state: "active", message: START_MESSAGES[stage] || null };
  }
  if (phase === "success") {
    return { stepKey, state: "complete", message: "確認しました。資格情報を保存しています…" };
  }
  if (phase === "error") {
    const detail = payload && typeof payload.message === "string" ? payload.message : null;
    return { stepKey, state: "error", message: detail, isError: true };
  }
  return null;
}
