// operator-embed.js: events の画面に埋め込んだテロップ操作（scripts/operator。window.operatorEmbed）とつなぎます。
// - 選んでいるものから文脈を作り（src/lib/operator-context.js）、変わったら setContext で渡す
// - ルビ辞書・操作ログのパネルを開いた・閉じたことを渡す（開いたときに読み込む）
// - ログインしたら、先に読み込んでおく（テロップ操作のパネルを開いたときに待たないように）
// テロップ操作を Vue のアプリに入れたら（第3段）、これはなくなる。
import { computed, effectScope, watch } from "vue";
import { buildOperatorContext, operatorContextSignature } from "../lib/operator-context.js";
import { authState } from "./auth-state.js";
import { selectionState, selectedEvent, eventSchedules, activePanel } from "./selection-state.js";
import { isScheduleSelectionCommitted } from "./shell-state.js";
import { presenceState } from "./presence-state.js";

let loading = null;

/** 埋め込みのテロップ操作を読み込み、使えるようになるまで待つ */
async function ensureOperatorEmbed() {
  if (!loading) {
    document.documentElement.dataset.operatorEmbedPrefix = "op-";
    loading = import("../../scripts/operator/index.js")
      .then(() => window.operatorEmbed?.waitUntilReady?.())
      .catch((error) => {
        loading = null;
        throw error;
      });
  }
  await loading;
  return window.operatorEmbed || null;
}

/** ログインしたら先に読み込んでおく */
export function preloadOperatorEmbed() {
  ensureOperatorEmbed().catch((error) => console.error("テロップ操作を読み込めませんでした", error));
}

/** テロップ操作に渡す文脈（選んでいるイベント・日程と、確定した日程） */
export const operatorContext = computed(() =>
  buildOperatorContext({
    event: selectedEvent.value,
    schedules: eventSchedules.value,
    selectedScheduleId: selectionState.selectedScheduleId,
    committedScheduleId: selectionState.committedScheduleId,
    committedScheduleLabel: selectionState.committedScheduleLabel,
    scheduleCommitted: isScheduleSelectionCommitted(selectionState.committedScheduleId, selectionState.selectedScheduleId),
    sessionId: presenceState.sessionId,
    ownerUid: authState.user?.uid
  })
);

async function applyContext(context) {
  const hasSelection = Boolean(context.eventId || context.scheduleId || context.eventName || context.scheduleLabel);
  // 何も選んでいなくて、まだ読み込んでもいなければ、読み込まない
  if (!hasSelection && !window.operatorEmbed?.app) return;
  const embed = await ensureOperatorEmbed();
  embed?.setContext?.(context);
}

/** ルビ辞書・操作ログのパネルを開いているか（開いたときに読み込む） */
async function applyToolPanels(panel) {
  const state = { dictionary: panel === "dictionary", logs: panel === "logs" };
  if (!window.operatorEmbed?.app && !state.dictionary && !state.logs) return;
  const embed = await ensureOperatorEmbed();
  embed?.setToolPanelsActive?.(state);
}

/** ログアウトしたとき、テロップ操作の中身を空にする */
export function resetOperatorEmbed() {
  try {
    window.operatorEmbed?.reset?.();
  } catch (error) {
    console.warn("テロップ操作を空にできませんでした", error);
  }
}

/** 見張りを始めます（EventsApp.vue が1回だけ呼ぶ）。止める関数を返す */
export function initOperatorEmbed() {
  const scope = effectScope(true);
  scope.run(() => {
    let applied = "";
    watch(
      () => operatorContextSignature(operatorContext.value),
      (signature) => {
        if (signature === applied) return;
        applied = signature;
        applyContext(operatorContext.value).catch((error) => {
          applied = "";
          console.error("テロップ操作に文脈を渡せませんでした", error);
        });
      },
      { immediate: true }
    );
    watch(activePanel, (panel) => {
      applyToolPanels(panel).catch((error) => console.error("ルビ辞書・操作ログを開けませんでした", error));
    });
    // ログインし直したら、前の人の文脈を残さない
    watch(
      () => authState.user,
      (user, previous) => {
        if (previous && !user) resetOperatorEmbed();
      }
    );
  });
  return () => scope.stop();
}
