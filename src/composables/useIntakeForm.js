// useIntakeForm.js: 質問フォーム・GL 応募フォームの段階と、画面に出す知らせです。
// 段階は1つ（phase）で持つので、「送信中なのに使えない」のような、ありえない組み合わせは作れない。
import { ref, computed, nextTick } from "vue";

/**
 * @typedef {"loading" | "blocked" | "ready" | "submitting" | "done"} IntakePhase
 *   loading: リンクを確かめている / blocked: 使えない（理由を出す） / ready: 入力できる / submitting: 送信中 / done: 送った（フォームを隠す）
 */

const LOADING_MESSAGE = "アクセス権を確認しています…";

/**
 * @param {{ guardId: string }} options guardId: 使えない理由を出す要素の id（出したらフォーカスを移す）
 */
export function useIntakeForm({ guardId }) {
  /** @type {import("vue").Ref<IntakePhase>} */
  const phase = ref("loading");
  const blockedReason = ref("");
  /** 送信ボタンの下の知らせ（type は "" / "progress" / "success" / "error"） */
  const feedback = ref({ message: "", type: "" });

  /** フォームの上に出す、確かめている・使えない理由 */
  const guardMessage = computed(() =>
    phase.value === "loading" ? LOADING_MESSAGE : phase.value === "blocked" ? blockedReason.value : ""
  );
  /** 入力できないか（確かめている・使えない・送った） */
  const isLocked = computed(() => phase.value !== "ready" && phase.value !== "submitting");
  const isSubmitting = computed(() => phase.value === "submitting");

  /** 使えなくして、理由を出す（理由にフォーカスを移す） */
  const block = (reason) => {
    blockedReason.value = reason;
    phase.value = "blocked";
    void nextTick(() => document.getElementById(guardId)?.focus());
  };
  const setFeedback = (message, type = "") => {
    feedback.value = { message, type };
  };
  const clearFeedback = () => setFeedback("");

  return { phase, guardMessage, isLocked, isSubmitting, feedback, block, setFeedback, clearFeedback };
}
